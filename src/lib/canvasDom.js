// 画布容器 DOM 常量与查询工具（供画布组件、快捷键和工具栏共用）
export const CANVAS_BOX_ID = "canvas-box";

// 返回画布容器的 CSS 宽高；容器尚未挂载时返回兜底尺寸 800×600
export function getCanvasBoxSize() {
  const rect = document.getElementById(CANVAS_BOX_ID)?.getBoundingClientRect();
  return { w: rect?.width ?? 800, h: rect?.height ?? 600 };
}
