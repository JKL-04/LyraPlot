// Tauri IPC 桥接层：集中封装前端对 Rust 后端命令的所有调用
// 图片和工程文件均以原始二进制（ArrayBuffer）读写，避免大文件转 JSON 数组造成的性能损耗

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

let envInfoCache = null;

export async function getEnvInfo() {
  if (!isTauri) return { testDir: "" };
  if (!envInfoCache) envInfoCache = await invoke("env_info");
  return envInfoCache;
}

const textEncoder = new TextEncoder();

// 打包 save_blob 的二进制协议：[4 字节小端路径长度][UTF-8 路径][文件内容]
function encodeSaveRequest(filePath, payloadBytes) {
  const pathBytes = textEncoder.encode(filePath);
  const buffer = new ArrayBuffer(4 + pathBytes.length + payloadBytes.byteLength);
  new DataView(buffer).setUint32(0, pathBytes.length, true);
  new Uint8Array(buffer, 4, pathBytes.length).set(pathBytes);
  new Uint8Array(buffer, 4 + pathBytes.length).set(payloadBytes);
  return buffer;
}

async function readFileBytes(path, name) {
  const raw = await invoke("read_bytes", { path });
  return { path, name, bytes: new Uint8Array(raw) };
}

async function readPickedFile(picked) {
  return picked ? readFileBytes(picked.path, picked.name) : null;
}

export const ipcBridge = {
  openImageDialog: async () =>
    isTauri ? readPickedFile(await invoke("pick_image")) : null,

  initialImage: async () =>
    isTauri ? readPickedFile(await invoke("initial_image")) : null,

  readImageAt: (path) => readFileBytes(path, path.split(/[\\/]/).pop() || path),

  openProjectDialog: async () => {
    const path = await invoke("pick_project");
    if (!path) return null;
    const raw = await invoke("read_bytes", { path });
    return { path, bytes: new Uint8Array(raw) };
  },

  chooseProjectPath: (defaultName) =>
    invoke("pick_save_path", { defaultName, extensions: ["pdproj", "tar"] }),

  saveFileTo: (path, bytes) => invoke("save_blob", encodeSaveRequest(path, bytes)),

  saveFileDialog: async ({ defaultName, filters, bytes }) => {
    const extensions = [...new Set(filters.flatMap((f) => f.extensions))];
    const path = await invoke("pick_save_path", { defaultName, extensions });
    return path && (await invoke("save_blob", encodeSaveRequest(path, bytes)))
      ? path
      : null;
  },

  setTitle: (title) => {
    if (!isTauri) {
      document.title = title;
      return;
    }
    invoke("set_title", { title });
  },

  onCloseRequest: (callback) => {
    if (!isTauri) return () => {};
    const unlisten = listen("close-request", () => callback());
    return () => {
      unlisten.then((off) => off());
    };
  },

  allowClose: () => {
    if (isTauri) invoke("allow_close");
  },
};
