// 顶部工具栏（只覆盖画布宽度）：打开/保存/导出、撤销重做、工具切换、缩放、校准模式、删除与帮助

import { useShallow } from "zustand/react/shallow";
import { exportCsv } from "../export/exporters.js";
import { getCanvasBoxSize } from "../lib/canvasDom.js";
import { shortcutLabel } from "../lib/shortcuts.js";
import { stripExtension } from "../model.js";
import {
  openImageFromDialog,
  openProjectFromDialog,
  saveProject,
} from "../session/actions.js";
import {
  useCanRedo,
  useCanUndo,
  usePoints,
  useStore,
  ZOOM_STEP,
} from "../store/useStore.js";
import { ToolbarButton, ToolbarSeparator } from "./ui.jsx";

export function Toolbar() {
  const hasImage = useStore((s) => Boolean(s.image));
  const tool = useStore((s) => s.tool);
  const points = usePoints();
  const selected = useStore((s) => s.selected);
  const fileName = useStore((s) => s.fileName);
  const tab = useStore((s) => s.tab);
  const loupe = useStore((s) => s.settings.loupe);
  const shortcuts = useStore((s) => s.shortcuts);
  const key = (id) => shortcutLabel(shortcuts[id], false);
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();
  // 只订阅 action 函数本身（Zustand 中 action 引用恒定），避免鼠标移动导致工具栏重渲染
  const {
    setTool,
    zoomBy,
    fit,
    setTab,
    setHelpOpen,
    setSettings,
    removePoints,
    notify,
    undo,
    redo,
  } = useStore(
    useShallow((s) => ({
      setTool: s.setTool,
      zoomBy: s.zoomBy,
      fit: s.fit,
      setTab: s.setTab,
      setHelpOpen: s.setHelpOpen,
      setSettings: s.setSettings,
      removePoints: s.removePoints,
      notify: s.notify,
      undo: s.undo,
      redo: s.redo,
    })),
  );

  const zoomFromCenter = (factor) => {
    const { w, h } = getCanvasBoxSize();
    zoomBy(factor, w / 2, h / 2);
  };

  const handleExportCsv = async () => {
    if (await exportCsv(points, stripExtension(fileName || "data"))) {
      notify(`已导出 ${points.length} 个点`);
    }
  };

  return (
    <header className="flex h-12 shrink-0 items-center gap-0.5 border-b border-line bg-panel px-2">
      <ToolbarButton
        icon="open"
        label={`打开图片 (${key("openImage")}) · 也可拖入或 Ctrl+V 粘贴`}
        onClick={() => void openImageFromDialog()}
      />
      <ToolbarButton
        icon="project"
        label={`打开工程 (${key("openProject")})`}
        onClick={() => void openProjectFromDialog()}
      />
      <ToolbarButton
        icon="save"
        label={`保存工程 (${key("saveProject")}) · 另存为 ${key("saveProjectAs")}`}
        onClick={() => void saveProject()}
        disabled={!hasImage}
      />
      <ToolbarSeparator />
      <ToolbarButton
        icon="undo"
        label={`撤销 (${key("undo")})`}
        onClick={() => undo()}
        disabled={!canUndo}
      />
      <ToolbarButton
        icon="redo"
        label={`重做 (${key("redo")})`}
        onClick={() => redo()}
        disabled={!canRedo}
      />
      <ToolbarSeparator />
      <ToolbarButton
        icon="pick"
        label={`取点 (${key("toolPick")}) · 在画布上点击取数据点`}
        onClick={() => {
          setTool("pick");
          setTab("data");
        }}
        active={tool === "pick" && tab !== "calib"}
      />
      <ToolbarButton
        icon="pan"
        label={`平移 (${key("toolPan")}) · 也可按住空格`}
        onClick={() => setTool("pan")}
        active={tool === "pan"}
      />
      <ToolbarButton
        icon="error"
        label={`误差棒 (${key("toolError")})：先点数据点，再点误差棒上下端`}
        onClick={() => {
          setTool("error");
          setTab("data");
        }}
        active={tool === "error" && tab !== "calib"}
        disabled={!hasImage}
      />
      <ToolbarSeparator />
      <ToolbarButton
        icon="zoom-out"
        label={`缩小 (${key("zoomOut")})`}
        onClick={() => zoomFromCenter(1 / ZOOM_STEP)}
        disabled={!hasImage}
      />
      <ToolbarButton
        icon="zoom-in"
        label={`放大 (${key("zoomIn")})`}
        onClick={() => zoomFromCenter(ZOOM_STEP)}
        disabled={!hasImage}
      />
      <ToolbarButton
        icon="fit"
        label={`适应窗口 (${key("fitView")})`}
        onClick={() => {
          const { w, h } = getCanvasBoxSize();
          fit(w, h);
        }}
        disabled={!hasImage}
      />
      <ToolbarButton
        icon="loupe"
        label={`像素放大镜 (${key("toggleLoupe")})：放大光标附近并显示精确像素坐标`}
        onClick={() => setSettings({ loupe: !loupe })}
        disabled={!hasImage}
        active={loupe}
      />
      <ToolbarSeparator />
      <ToolbarButton
        icon="calibrate"
        label={`校准模式 (${key("toggleCalib")})：在画布上点击放置校准点`}
        onClick={() => {
          if (tab === "calib") {
            setTab("data");
          } else {
            setTool("pick");
            setTab("calib");
          }
        }}
        disabled={!hasImage}
        active={tab === "calib"}
      />
      <ToolbarButton
        icon="delete"
        label={`删除选中点 (${key("deleteSelected")})`}
        onClick={() => removePoints(selected)}
        disabled={!selected.length}
      />
      <ToolbarSeparator />
      <ToolbarButton
        icon="export"
        label={`导出 CSV (${key("exportCsv")})`}
        onClick={() => void handleExportCsv()}
        disabled={!points.length}
      />
      <div className="ml-auto flex items-center gap-1">
        <ToolbarButton
          icon="help"
          label={`使用帮助与快捷键 (${key("openHelp")})`}
          onClick={() => setHelpOpen(true, "start")}
        />
      </div>
    </header>
  );
}
