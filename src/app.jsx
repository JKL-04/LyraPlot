// LyraPlot 根组件：组装各面板，处理全局快捷键、文件拖放、启动打开、窗口标题同步与关闭前确认

import { getCurrentWebview } from "@tauri-apps/api/webview";
import * as React from "react";
import { CanvasView } from "./components/CanvasView.jsx";
import { HelpDialog } from "./components/HelpDialog.jsx";
import { SavePromptDialog } from "./components/SavePromptDialog.jsx";
import { SidePanel } from "./components/SidePanel.jsx";
import { StatusBar } from "./components/StatusBar.jsx";
import { Toolbar } from "./components/Toolbar.jsx";
import { exportCsv } from "./export/exporters.js";
import { getCanvasBoxSize } from "./lib/canvasDom.js";
import { ipcBridge, isTauri } from "./ipc/bridge.js";
import { currentStep, stripExtension } from "./model.js";
import { findShortcutAction } from "./lib/shortcuts.js";
import {
  confirmDiscardChanges,
  loadDroppedImageFile,
  loadPastedImageBlob,
  loadSavedShortcuts,
  openImageByPath,
  openImageFromDialog,
  openProjectFromDialog,
  saveProject,
} from "./session/actions.js";
import { useStore, ZOOM_STEP } from "./store/useStore.js";

const IMAGE_FILE_RE = /\.(png|jpe?g|bmp|tiff?|gif|webp)$/i;
let initialImageLoaded = false;

export default function App() {
  const toast = useStore((state) => state.toast);
  const fileName = useStore((state) => state.fileName);
  const dirty = useStore((state) => state.dirty);

  // 启动时读回已保存的快捷键设置（没有保存过时保持默认）
  React.useEffect(() => {
    loadSavedShortcuts();
  }, []);

  // 启动时检查命令行是否带入了图片路径（例如双击关联文件打开）
  React.useEffect(() => {
    (async () => {
      if (initialImageLoaded) return;
      initialImageLoaded = true;
      const initial = await ipcBridge.initialImage();
      if (initial) await useStore.getState().loadImage(initial);
    })();
  }, []);

  // 同步窗口标题：未保存时加圆点提示
  React.useEffect(() => {
    ipcBridge.setTitle(`${dirty ? "● " : ""}${fileName || "未命名"} — LyraPlot`);
  }, [fileName, dirty]);

  // 监听操作系统级文件拖放到窗口（Tauri 原生拖放事件）
  React.useEffect(() => {
    if (!isTauri) return;
    let active = true;
    const unlistenPromise = getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type !== "drop") return;
      const imagePath = event.payload.paths.find((p) => IMAGE_FILE_RE.test(p));
      if (imagePath && active) openImageByPath(imagePath);
    });
    return () => {
      active = false;
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, []);

  // Ctrl+V：粘贴剪贴板里的图片（截图、复制的图片）；在输入框里粘贴文字时不拦截
  React.useEffect(() => {
    const onPaste = (event) => {
      const target = event.target;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.kind === "file" && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            void loadPastedImageBlob(file);
          }
          return;
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  // 拦截窗口关闭请求，确认未保存修改后再放行
  React.useEffect(() => {
    return ipcBridge.onCloseRequest(async () => {
      if (await confirmDiscardChanges()) ipcBridge.allowClose();
    });
  }, []);

  // 全局快捷键（输入框聚焦时不触发）；具体按键由「帮助 → 快捷键」里的配置决定
  React.useEffect(() => {
    const onKeyDown = (event) => {
      const target = event.target;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const store = useStore.getState();

      // Esc 固定：关闭弹窗并退出校准模式
      if (
        event.key === "Escape" &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey
      ) {
        store.setTab("data");
        store.setHelpOpen(false);
        return;
      }

      const action = findShortcutAction(store.shortcuts, event);
      if (!action) return;
      event.preventDefault();

      switch (action) {
        case "openImage":
          openImageFromDialog();
          break;
        case "openProject":
          openProjectFromDialog();
          break;
        case "saveProject":
          saveProject(false);
          break;
        case "saveProjectAs":
          saveProject(true);
          break;
        case "exportCsv": {
          const points = currentStep(store.history).points;
          if (points.length) exportCsv(points, stripExtension(store.fileName || "data"));
          break;
        }
        case "undo":
          store.undo();
          break;
        case "redo":
          store.redo();
          break;
        case "deleteSelected":
          if (store.selected.length) store.removePoints(store.selected);
          break;
        case "zoomIn": {
          const { w, h } = getCanvasBoxSize();
          store.zoomBy(ZOOM_STEP, w / 2, h / 2);
          break;
        }
        case "zoomOut": {
          const { w, h } = getCanvasBoxSize();
          store.zoomBy(1 / ZOOM_STEP, w / 2, h / 2);
          break;
        }
        case "fitView": {
          const { w, h } = getCanvasBoxSize();
          store.fit(w, h);
          break;
        }
        case "toggleLoupe":
          store.setSettings({ loupe: !store.settings.loupe });
          break;
        case "toolPick":
          store.setTool("pick");
          store.setTab("data");
          break;
        case "toolPan":
          store.setTool("pan");
          break;
        case "toolError":
          store.setTool("error");
          store.setTab("data");
          break;
        case "toggleCalib":
          if (store.tab === "calib") {
            store.setTab("data");
          } else {
            store.setTool("pick");
            store.setTab("calib");
          }
          break;
        case "openHelp":
          store.setHelpOpen(!store.helpOpen, "start");
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div
      className="flex h-full flex-col"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (file) loadDroppedImageFile(file);
      }}
    >
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <Toolbar />
          <div className="relative flex min-h-0 flex-1">
            <CanvasView />
          </div>
          <StatusBar />
        </div>
        <SidePanel />
      </div>
      <HelpDialog />
      <SavePromptDialog />
      {toast && (
        <div
          className={`pointer-events-none fixed bottom-12 left-1/2 z-50 -translate-x-1/2 rounded-lg px-3 py-1.5 text-xs shadow-lg ${toast.kind === "error" ? "bg-danger text-white" : "bg-ink/90 text-white"}`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
