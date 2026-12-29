#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// LyraPlot 后端（Tauri 2）——由原 lyraplot.exe 反编译恢复
// 职责：原生文件对话框、工程/图片文件二进制读写、测试模式探测、窗口标题与关闭确认流程。
// 图片解码与取点逻辑全部在前端完成，后端只负责按字节读写文件。

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Emitter, WebviewWindow, WindowEvent};
use tauri_plugin_dialog::DialogExt;

/// 支持的图片扩展名（大小写不敏感），与原程序内嵌表一致。
const IMAGE_EXTENSIONS: [&str; 8] = ["png", "jpg", "jpeg", "bmp", "tif", "tiff", "gif", "webp"];

/// 关闭确认放行标志：false 时拦截窗口关闭并通知前端确认；调用 allow_close 后设为 true。
static ALLOW_CLOSE: AtomicBool = AtomicBool::new(false);

/// 自动化测试目录：环境变量 PD_TEST_DIR 非空时启用测试模式（不弹文件对话框、关闭不询问保存）。
fn pd_test_dir() -> Option<String> {
    std::env::var("PD_TEST_DIR").ok().filter(|s| !s.is_empty())
}

/// 选择文件返回给前端的结构：{ path, name }。
#[derive(Debug, Clone, Serialize)]
struct PickedFile {
    path: String,
    name: String,
}

impl PickedFile {
    fn from_path(path: &Path) -> Self {
        Self {
            path: path.to_string_lossy().to_string(),
            name: path
                .file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_default(),
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct EnvInfo {
    test_dir: String,
}

/// 返回测试模式信息；前端会缓存结果。
#[tauri::command]
fn env_info() -> EnvInfo {
    EnvInfo {
        test_dir: pd_test_dir().unwrap_or_default(),
    }
}

/// 扫描命令行参数（跳过 argv[0]），返回第一个扩展名属于图片列表的参数路径。
#[tauri::command]
fn initial_image() -> Option<PickedFile> {
    for arg in std::env::args().skip(1) {
        let path = PathBuf::from(&arg);
        let is_image = path
            .extension()
            .and_then(|s| s.to_str())
            .map(|ext| IMAGE_EXTENSIONS.iter().any(|e| e.eq_ignore_ascii_case(ext)))
            .unwrap_or(false);
        if is_image {
            return Some(PickedFile::from_path(&path));
        }
    }
    None
}

/// 弹出图片打开对话框，返回 { path, name } 或 null。
#[tauri::command]
async fn pick_image(app: AppHandle) -> Option<PickedFile> {
    let file = app
        .dialog()
        .file()
        .add_filter("图片", &IMAGE_EXTENSIONS)
        .blocking_pick_file()?;
    let path = file.as_path()?;
    Some(PickedFile::from_path(path))
}

/// 弹出工程文件打开对话框（pdproj / tar），返回路径字符串或 null。
/// 测试模式（PD_TEST_DIR 非空）下直接返回 <PD_TEST_DIR>/test.pdproj（若该文件存在）。
#[tauri::command]
async fn pick_project(app: AppHandle) -> Option<String> {
    if let Some(test_dir) = pd_test_dir() {
        let path = PathBuf::from(test_dir).join("test.pdproj");
        return if path.is_file() {
            Some(path.to_string_lossy().to_string())
        } else {
            None
        };
    }

    let file = app
        .dialog()
        .file()
        .add_filter("工程文件", &["pdproj", "tar"])
        .blocking_pick_file()?;
    let path = file.as_path()?;
    Some(path.to_string_lossy().to_string())
}

/// 弹出保存路径对话框，返回所选路径字符串或 null。
/// 测试模式下直接返回 <PD_TEST_DIR>/<defaultName>，不弹窗也不写文件。
#[tauri::command(rename_all = "camelCase")]
async fn pick_save_path(
    app: AppHandle,
    default_name: String,
    extensions: Vec<String>,
) -> Option<String> {
    if let Some(test_dir) = pd_test_dir() {
        let path = PathBuf::from(test_dir).join(&default_name);
        return Some(path.to_string_lossy().to_string());
    }

    let mut builder = app.dialog().file().set_file_name(&default_name);
    if !extensions.is_empty() {
        let ext_refs: Vec<&str> = extensions.iter().map(String::as_str).collect();
        builder = builder.add_filter("文件", &ext_refs);
    }
    let file = builder.blocking_save_file()?;
    let path = file.as_path()?;
    Some(path.to_string_lossy().to_string())
}

/// 按路径读取文件全部字节，以原始二进制响应返回（前端拿到 ArrayBuffer）；失败返回 "读取失败：..." 错误。
#[tauri::command]
fn read_bytes(path: String) -> Result<tauri::ipc::Response, String> {
    std::fs::read(&path)
        .map(tauri::ipc::Response::new)
        .map_err(|e| format!("读取失败：{e}"))
}

/// 原子保存文件。
/// 前端传入原始二进制请求体：前 4 字节为小端 u32 路径长度 n，随后 n 字节为 UTF-8 路径，其余为文件内容。
/// 先写入同目录临时文件 .{文件名}.tmp-{pid}，再重命名替换目标文件，避免写坏工程或导出文件。
#[tauri::command]
fn save_blob(request: Request<'_>) -> Result<bool, String> {
    let bytes: &[u8] = match request.body() {
        InvokeBody::Raw(b) => b.as_slice(),
        _ => return Err("请求体必须是二进制".to_string()),
    };
    if bytes.len() < 4 {
        return Err("数据长度非法".to_string());
    }
    let path_len = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize;
    let rest = &bytes[4..];
    if rest.len() < path_len {
        return Err("路径长度非法".to_string());
    }
    let (path_bytes, content) = rest.split_at(path_len);
    let path_str =
        std::str::from_utf8(path_bytes).map_err(|_| "路径不是合法的 UTF-8".to_string())?;
    let path = Path::new(path_str);
    let dir = path.parent().unwrap_or_else(|| Path::new("."));
    std::fs::create_dir_all(dir).map_err(|e| format!("写入失败：{e}"))?;

    let file_name = path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("file");
    let tmp_path = dir.join(format!(".{}.tmp-{}", file_name, std::process::id()));
    std::fs::write(&tmp_path, content).map_err(|e| format!("写入失败：{e}"))?;
    if let Err(err) = std::fs::rename(&tmp_path, path) {
        let _ = std::fs::remove_file(&tmp_path);
        return Err(format!("写入失败：{err}"));
    }
    Ok(true)
}

/// 设置调用窗口标题（忽略系统设置失败）。
#[tauri::command]
fn set_title(window: WebviewWindow, title: String) {
    let _ = window.set_title(&title);
}

/// 用户确认关闭后调用：置位放行标志并关闭窗口。
#[tauri::command]
fn allow_close(window: WebviewWindow) {
    ALLOW_CLOSE.store(true, Ordering::SeqCst);
    let _ = window.close();
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            pick_image,
            initial_image,
            pick_project,
            read_bytes,
            pick_save_path,
            save_blob,
            set_title,
            allow_close,
            env_info
        ])
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if !ALLOW_CLOSE.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = window.emit("close-request", ());
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
