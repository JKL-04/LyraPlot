// 全局状态仓库（Zustand）与细粒度选择器 Hook
// 数据修改统一经 commitDoc 写入历史栈并自动重算坐标、同步脏标记。
// 组件订阅规范：
//   - 只取字段：useStore((s) => s.tool)
//   - 取多个 action：useStore(useShallow((s) => ({ ... })))，避免鼠标移动时整片面板跟着重渲染。

import { create } from "zustand";
import { defaultShortcuts, sanitizeShortcuts } from "../lib/shortcuts.js";
import {
  CALIB_POINT_COUNT,
  orthogonalizeCalibPoints,
  applyCalibration,
  breakHistoryCoalescing,
  canRedo,
  canUndo,
  createHistory,
  currentStep,
  docFingerprint,
  emptyDoc,
  pushHistory,
  recomputePoints,
  redoHistory,
  resetHistory,
  sameDoc,
  undoHistory,
} from "../model.js";

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 32;
export const ZOOM_STEP = 1.4;

export const useStore = create((set, get) => {
  const getDoc = () => currentStep(get().history);

  // 写入文档历史并同步 model / points / selected / dirty；若内容无变化则不产生历史记录
  const commitDoc = (doc, coalesceKey = "") => {
    const state = get();
    const { model, points } = recomputePoints(doc);
    const nextDoc = { ...doc, points };
    const nextHistory = pushHistory(state.history, nextDoc, {
      key: coalesceKey,
      equals: sameDoc,
    });
    if (nextHistory === state.history) return;

    const step = currentStep(nextHistory);
    const aliveIds = new Set(step.points.map((p) => p.id));
    set({
      history: nextHistory,
      model,
      selected: state.selected.filter((id) => aliveIds.has(id)),
      dirty: docFingerprint(step) !== state.savedKey,
    });
  };

  const patchDoc = (patch, coalesceKey = "") =>
    commitDoc({ ...getDoc(), ...patch }, coalesceKey);

  return {
    history: createHistory(emptyDoc()),
    model: null,
    image: null,
    imageSize: { w: 0, h: 0 },
    fileName: "",
    filePath: "",
    imageBytes: null,
    projectPath: "",
    savedKey: "",
    dirty: false,
    view: { zoom: 1, tx: 0, ty: 0 },
    tool: "pick",
    cursor: null,
    selected: [],
    settings: {
      crosshair: true,
      markerColor: "#2563eb",
      calibColor: "#f97316",
      showMarkers: true,
      loupe: true,
      errKind: "se",
    },
    shortcuts: defaultShortcuts(),
    tab: "data",
    helpOpen: false,
    helpSection: "start",
    toast: null,

    async loadImage({ bytes, name, path }) {
      try {
        const image = await createImageBitmap(new Blob([bytes]));
        get().image?.close();
        set({
          image,
          imageSize: { w: image.width, h: image.height },
          fileName: name,
          filePath: path ?? "",
          imageBytes: bytes,
          history: resetHistory(emptyDoc()),
          model: null,
          selected: [],
          view: { zoom: 1, tx: 0, ty: 0 },
          projectPath: "",
          savedKey: "",
          dirty: true,
          tab: "calib",
        });
      } catch {
        get().notify("这个文件解不出来，换一张图片试试", "error");
      }
    },

    async loadProject({ doc, image: imagePayload, projectPath, view, settings }) {
      if (!imagePayload) {
        get().notify("工程里没有图片", "error");
        return false;
      }
      try {
        const image = await createImageBitmap(new Blob([imagePayload.bytes]));
        get().image?.close();
        const normalizedDoc = {
          ...doc,
          calibPoints: (doc.calibPoints || []).slice(0, CALIB_POINT_COUNT),
        };
        const { model, points } = recomputePoints(normalizedDoc);
        const nextDoc = { ...normalizedDoc, points };
        set({
          image,
          imageSize: { w: image.width, h: image.height },
          fileName: imagePayload.name,
          filePath: imagePayload.path ?? "",
          imageBytes: imagePayload.bytes,
          history: createHistory(nextDoc),
          model,
          selected: [],
          tab: "data",
          projectPath,
          savedKey: docFingerprint(nextDoc),
          dirty: false,
          ...(view ? { view } : {}),
          ...(settings ? { settings: { ...get().settings, ...settings } } : {}),
        });
        return true;
      } catch {
        get().notify("工程里的图片解不开，可能已损坏", "error");
        return false;
      }
    },

    markSaved: (projectPath) => {
      const doc = getDoc();
      set({
        projectPath,
        savedKey: docFingerprint(doc),
        dirty: false,
      });
    },

    setView: (view) => set({ view }),

    fit: (width, height) => {
      const { imageSize } = get();
      if (!imageSize.w || !width) return;
      const zoom = Math.min(width / imageSize.w, height / imageSize.h) * 0.94;
      set({
        view: {
          zoom,
          tx: (width - imageSize.w * zoom) / 2,
          ty: (height - imageSize.h * zoom) / 2,
        },
      });
    },

    zoomBy: (factor, centerX, centerY) => {
      const { view } = get();
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor));
      const ratio = zoom / view.zoom;
      set({
        view: {
          zoom,
          tx: centerX - (centerX - view.tx) * ratio,
          ty: centerY - (centerY - view.ty) * ratio,
        },
      });
    },

    setTool: (tool) => set({ tool }),
    setCursor: (cursor) => set({ cursor }),

    setPlotType: (plotType) => {
      if (plotType !== getDoc().plotType) {
        patchDoc({ plotType }, "plotType");
      }
    },

    setSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),
    setShortcuts: (shortcuts) => set({ shortcuts: sanitizeShortcuts(shortcuts) }),
    setTab: (tab) => set({ tab }),
    setHelpOpen: (helpOpen, section) =>
      set(section ? { helpOpen, helpSection: section } : { helpOpen }),
    setHelpSection: (helpSection) => set({ helpSection }),

    // 校准点固定 3 个：放满后不再新增，返回 false
    addCalibPoint: (px, py) => {
      const doc = getDoc();
      if (doc.calibPoints.length >= CALIB_POINT_COUNT) return false;
      patchDoc({ calibPoints: [...doc.calibPoints, { px, py, dx: 0, dy: 0 }] });
      return true;
    },

    // 可改像素坐标（px/py）或真实坐标（dx/dy）；同一点连续修改合并成一步历史
    updateCalibPoint: (index, patch) => {
      const points = getDoc().calibPoints;
      if (index < 0 || index >= points.length) return;
      patchDoc(
        {
          calibPoints: points.map((pt, i) => (i === index ? { ...pt, ...patch } : pt)),
        },
        `calib-${index}`,
      );
    },

    removeCalibPoint: (index) => {
      patchDoc({
        calibPoints: getDoc().calibPoints.filter((_, i) => i !== index),
      });
    },

    // 直角拉直：自动识别直角顶点并把另外两点贴齐它的水平 / 垂直线（单步历史，可一次撤销）
    orthogonalizeCalib: () => {
      const doc = getDoc();
      const result = orthogonalizeCalibPoints(doc.calibPoints);
      if (!result) return { ok: false, changes: [] };
      const info = {
        cornerIndex: result.cornerIndex,
        horizontalIndex: result.horizontalIndex,
        verticalIndex: result.verticalIndex,
      };
      if (!result.changes.length) return { ok: true, changes: [], ...info };
      commitDoc({ ...doc, calibPoints: result.points });
      return { ok: true, changes: result.changes, ...info };
    },

    clearCalib: () => {
      const doc = getDoc();
      commitDoc({
        ...doc,
        calibPoints: [],
        points: doc.points.map((p) => ({ ...p, x: NaN, y: NaN })),
      });
    },

    addPoint: (px, py) => {
      const state = get();
      if (!state.model) {
        state.notify("先做三点校准，再取数据点");
        return;
      }
      const doc = getDoc();
      const { x, y } = applyCalibration(state.model, px, py);
      commitDoc({
        ...doc,
        points: [...doc.points, { id: Date.now() + Math.random(), px, py, x, y }],
      });
    },

    setPointError: (pointId, errPx) => {
      const points = getDoc().points.map((p) =>
        p.id === pointId
          ? { ...p, ...(errPx == null ? { errPx: undefined } : { errPx }) }
          : p,
      );
      patchDoc({ points }, "err");
    },

    setErrKind: (errKind) => set({ settings: { ...get().settings, errKind } }),

    select: (ids) => set({ selected: ids }),

    removePoints: (ids) => {
      if (!ids.length) return;
      const idSet = new Set(ids);
      patchDoc({ points: getDoc().points.filter((p) => !idSet.has(p.id)) });
    },

    clearPoints: () => {
      if (getDoc().points.length) patchDoc({ points: [] });
    },

    undo: () => {
      const state = get();
      if (!canUndo(state.history)) return;
      const history = undoHistory(state.history);
      const step = currentStep(history);
      const { model } = recomputePoints(step);
      const aliveIds = new Set(step.points.map((p) => p.id));
      set({
        history,
        model,
        selected: state.selected.filter((id) => aliveIds.has(id)),
        dirty: docFingerprint(step) !== state.savedKey,
      });
    },

    redo: () => {
      const state = get();
      if (!canRedo(state.history)) return;
      const history = redoHistory(state.history);
      const step = currentStep(history);
      const { model } = recomputePoints(step);
      const aliveIds = new Set(step.points.map((p) => p.id));
      set({
        history,
        model,
        selected: state.selected.filter((id) => aliveIds.has(id)),
        dirty: docFingerprint(step) !== state.savedKey,
      });
    },

    endEdit: () => {
      const history = get().history;
      const nextHistory = breakHistoryCoalescing(history);
      if (nextHistory !== history) set({ history: nextHistory });
    },

    notify: (text, kind = "info") => {
      set({ toast: { text, kind } });
      setTimeout(() => {
        if (get().toast?.text === text) set({ toast: null });
      }, 2600);
    },
  };
});

export const usePoints = () => useStore((s) => currentStep(s.history).points);
export const useCalibPoints = () => useStore((s) => currentStep(s.history).calibPoints);
export const usePlotType = () => useStore((s) => currentStep(s.history).plotType);
export const useCanUndo = () => useStore((s) => canUndo(s.history));
export const useCanRedo = () => useStore((s) => canRedo(s.history));
