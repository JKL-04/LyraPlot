// 会话级业务流程（串联未保存确认、文件对话框、工程读写与图片加载）
// 与纯状态仓库解耦：store 管数据状态，这里管“保存 / 放弃 / 取消”等完整操作流

import { getEnvInfo, ipcBridge } from "../ipc/bridge.js";
import {
  canonicalizeShortcut,
  defaultShortcuts,
  findShortcutConflict,
  sanitizeShortcuts,
} from "../lib/shortcuts.js";
import {
  baseName,
  currentStep,
  parseProjectFile,
  PROJECT_EXT,
  sanitizeFileName,
  serializeProject,
  stripExtension,
} from "../model.js";
import { askSaveConfirm } from "./confirm.js";
import { useStore } from "../store/useStore.js";

async function askUnsavedDecision(fileName) {
  // 自动化测试模式（PD_TEST_DIR）下不弹确认框，直接丢弃修改
  return (await getEnvInfo()).testDir ? "discard" : askSaveConfirm(fileName);
}

// 返回 true 表示可以继续后续操作（放弃或保存成功），false 表示用户取消或保存失败
export async function confirmDiscardChanges() {
  const state = useStore.getState();
  if (!state.image || !state.dirty) return true;
  const decision = await askUnsavedDecision(state.fileName || "未命名");
  if (decision === "cancel") return false;
  if (decision === "discard") return true;
  return saveProject();
}

export async function saveProject(forceDialog = false) {
  const state = useStore.getState();
  if (!state.image || !state.imageBytes) {
    state.notify("还没有打开图片，无法保存工程", "error");
    return false;
  }

  const doc = currentStep(state.history);
  const targetPath =
    !forceDialog && state.projectPath
      ? state.projectPath
      : await ipcBridge.chooseProjectPath(
          `${stripExtension(state.fileName || "项目")}.${PROJECT_EXT}`,
        );
  if (!targetPath) return false;

  const projectBytes = serializeProject(
    {
      doc,
      image: {
        name: state.fileName,
        bytes: state.imageBytes,
        path: state.filePath || undefined,
      },
      view: state.view,
      settings: state.settings,
    },
    sanitizeFileName(stripExtension(baseName(targetPath))),
  );

  if (await ipcBridge.saveFileTo(targetPath, projectBytes)) {
    useStore.getState().markSaved(targetPath);
    state.notify(forceDialog ? "已另存为" : "已保存");
    return true;
  }
  state.notify("保存失败，文件可能正被占用", "error");
  return false;
}

export async function openProjectFromDialog() {
  const file = await ipcBridge.openProjectDialog();
  if (!file) return false;
  if (!(await confirmDiscardChanges())) return true;

  const parsed = parseProjectFile(file.bytes);
  if (!parsed.ok) {
    useStore.getState().notify(parsed.error, "error");
    return false;
  }

  const loaded = await useStore.getState().loadProject({
    doc: parsed.payload.doc,
    image: {
      name: parsed.payload.image.name,
      bytes: parsed.payload.image.bytes,
      path: parsed.payload.image.path,
    },
    projectPath: file.path,
    view: parsed.payload.view,
    settings: parsed.payload.settings,
  });

  if (loaded) {
    const message = parsed.warnings.length
      ? `工程已打开（${parsed.warnings.join("；")}）`
      : "工程已打开";
    useStore.getState().notify(message, parsed.warnings.length ? "error" : "info");
  }
  return loaded;
}

export async function openImageFromDialog() {
  if (!(await confirmDiscardChanges())) return false;
  const image = await ipcBridge.openImageDialog();
  if (!image) return false;
  await useStore.getState().loadImage(image);
  return true;
}

export async function loadDroppedImageFile(file) {
  if (!(await confirmDiscardChanges())) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  await useStore.getState().loadImage({ name: file.name, bytes });
}

const PASTED_IMAGE_EXTENSIONS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/bmp": "bmp",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/tiff": "tiff",
};

const pad2 = (value) => String(value).padStart(2, "0");

// 生成剪贴板图片文件名，例如：剪贴板图片-20261228-195512.png
export function buildPastedImageName(mimeType, date = new Date()) {
  const ext = PASTED_IMAGE_EXTENSIONS[mimeType] || "png";
  const stamp =
    `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}` +
    `-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
  return `剪贴板图片-${stamp}.${ext}`;
}

// Ctrl+V 粘贴剪贴板里的图片（截图或复制的图片）
export async function loadPastedImageBlob(blob) {
  if (!(await confirmDiscardChanges())) return false;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  await useStore.getState().loadImage({
    name: buildPastedImageName(blob.type),
    bytes,
  });
  return true;
}

export async function openImageByPath(path) {
  if (!(await confirmDiscardChanges())) return;
  const image = await ipcBridge.readImageAt(path);
  await useStore.getState().loadImage(image);
}

// 快捷键设置：保存在程序内置浏览器（WebView2）的本地存储里，不生成额外配置文件
export const SHORTCUTS_STORAGE_KEY = "lyraplot.shortcuts";

function shortcutStorage() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function persistShortcuts(shortcuts) {
  try {
    shortcutStorage()?.setItem(
      SHORTCUTS_STORAGE_KEY,
      JSON.stringify({ shortcuts }),
    );
  } catch {
    // 本地存储不可用时不阻塞界面操作
  }
}

export function loadSavedShortcuts() {
  try {
    const raw = shortcutStorage()?.getItem(SHORTCUTS_STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved?.shortcuts) {
      useStore.getState().setShortcuts(sanitizeShortcuts(saved.shortcuts));
    }
  } catch {
    // 读取失败时保持默认快捷键
  }
}

// 返回 null 表示修改成功；返回冲突对象时界面据此提示原因
export function updateShortcut(actionId, shortcut) {
  const state = useStore.getState();
  const conflict = findShortcutConflict(state.shortcuts, actionId, shortcut);
  if (conflict) return conflict;
  const canonical = canonicalizeShortcut(shortcut);
  if (!canonical) return { type: "invalid", message: "这个按键不能用作快捷键，换一个" };
  state.setShortcuts({ ...state.shortcuts, [actionId]: canonical });
  persistShortcuts(useStore.getState().shortcuts);
  return null;
}

export function restoreDefaultShortcuts() {
  useStore.getState().setShortcuts(defaultShortcuts());
  persistShortcuts(useStore.getState().shortcuts);
}
