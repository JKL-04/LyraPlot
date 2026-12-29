// 主画布组件：Canvas 2D 绘制图片、网格、校准点、数据点与误差棒，处理取点/框选/平移/滚轮缩放
// 画布直接订阅 store 并用 requestAnimationFrame 合并重绘，不随每次光标移动触发 React 组件渲染。

import * as React from "react";
import { CANVAS_BOX_ID } from "../lib/canvasDom.js";
import { shortcutLabel } from "../lib/shortcuts.js";
import {
  CALIB_POINT_COUNT,
  applyCalibration,
  currentStep,
  formatNumber,
  imageToScreen,
  screenToImage,
} from "../model.js";
import { openImageFromDialog } from "../session/actions.js";
import { useStore } from "../store/useStore.js";
import { Icon } from "./Icons.jsx";

const CANVAS_BACKGROUND_COLOR = "#f0f1f4";
const GRID_DOT_COLOR = "#dcdfe5";
const SELECTED_COLOR = "#dc2626";
const MARQUEE_THRESHOLD_PX = 3;
const LOUPE_RADIUS = 54;
const LOUPE_GAP = 16;
const LOUPE_MARGIN = 8;
const LOUPE_EXTRA_ZOOM = 3;

// 找屏幕上距离 (x, y) 不超过 radius 像素的数据点
function findPointNearScreen(state, x, y, radius) {
  return currentStep(state.history).points.find((point) => {
    const pos = imageToScreen(point.px, point.py, state.view);
    return Math.hypot(pos.x - x, pos.y - y) <= radius;
  });
}

// 找屏幕上距离 (x, y) 最近且在半径内的校准点，返回 { index, point } 或 null
function findCalibNearScreen(state, x, y, radius) {
  let best = null;
  currentStep(state.history).calibPoints.forEach((point, index) => {
    const pos = imageToScreen(point.px, point.py, state.view);
    const dist = Math.hypot(pos.x - x, pos.y - y);
    if (dist <= radius && (!best || dist < best.dist)) {
      best = { index, point, dist };
    }
  });
  return best;
}

// 圆角矩形路径（编号徽章与放大镜读数条用，避免依赖 ctx.roundRect）
function roundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

// 像素放大镜：在光标旁显示局部放大画面、十字准星和像素 / 数据坐标
function drawLoupe(ctx, state, w, h) {
  const { image, cursor, model } = state;
  if (!image || !cursor) return;
  if (
    cursor.px < 0 ||
    cursor.py < 0 ||
    cursor.px > image.width ||
    cursor.py > image.height
  ) {
    return;
  }
  const radius = LOUPE_RADIUS;
  const data = model ? applyCalibration(model, cursor.px, cursor.py) : null;
  const lines = [`像素 ${cursor.px.toFixed(1)}, ${cursor.py.toFixed(1)}`];
  if (data) lines.push(`数据 ${formatNumber(data.x, 5)}, ${formatNumber(data.y, 5)}`);

  ctx.save();
  ctx.font = '500 10.5px "Microsoft YaHei UI", system-ui, sans-serif';
  const textWidth = Math.max(...lines.map((line) => ctx.measureText(line).width));
  const pillW = Math.ceil(textWidth) + 16;
  const pillH = lines.length * 15 + 8;
  const pillGap = 6;
  const blockH = radius * 2 + pillGap + pillH;
  if (w < radius * 2 + LOUPE_MARGIN * 2 || h < blockH + LOUPE_MARGIN * 2) {
    ctx.restore();
    return;
  }

  const pos = imageToScreen(cursor.px, cursor.py, state.view);
  let cx = pos.x + radius + LOUPE_GAP;
  if (cx + radius + LOUPE_MARGIN > w) cx = pos.x - radius - LOUPE_GAP;
  cx = Math.max(radius + LOUPE_MARGIN, Math.min(w - radius - LOUPE_MARGIN, cx));
  let cy = pos.y;
  if (cy - radius < LOUPE_MARGIN) cy = LOUPE_MARGIN + radius;
  if (cy + radius + pillGap + pillH + LOUPE_MARGIN > h) {
    cy = h - radius - pillGap - pillH - LOUPE_MARGIN;
  }
  const pillX = Math.max(
    LOUPE_MARGIN,
    Math.min(w - pillW - LOUPE_MARGIN, cx - pillW / 2),
  );
  const pillY = cy + radius + pillGap;

  // 带阴影的圆形底盘
  ctx.save();
  ctx.shadowColor = "rgba(17, 24, 39, 0.28)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = "#111827";
  ctx.fill();
  ctx.restore();

  // 放大后的局部画面（圆形裁剪，超出图片范围的部分保留深色底）
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = "#111827";
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  const scale = state.view.zoom * LOUPE_EXTRA_ZOOM;
  const srcSize = (radius * 2) / scale;
  const sx = cursor.px - srcSize / 2;
  const sy = cursor.py - srcSize / 2;
  const sx0 = Math.max(0, sx);
  const sy0 = Math.max(0, sy);
  const sx1 = Math.min(image.width, sx + srcSize);
  const sy1 = Math.min(image.height, sy + srcSize);
  if (sx1 > sx0 && sy1 > sy0) {
    ctx.imageSmoothingEnabled = true;
    const dstX = cx - radius + ((sx0 - sx) / srcSize) * radius * 2;
    const dstY = cy - radius + ((sy0 - sy) / srcSize) * radius * 2;
    const dstW = ((sx1 - sx0) / srcSize) * radius * 2;
    const dstH = ((sy1 - sy0) / srcSize) * radius * 2;
    ctx.drawImage(image, sx0, sy0, sx1 - sx0, sy1 - sy0, dstX, dstY, dstW, dstH);
  }

  // 十字准星：先深色粗线再白色细线，深浅背景都看得清
  const gap = 7;
  for (const [color, lineWidth] of [
    ["rgba(17, 24, 39, 0.55)", 3.4],
    ["rgba(255, 255, 255, 0.95)", 1.2],
  ]) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = "#2563eb";
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // 白色镜框 + 细灰外圈
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(17, 24, 39, 0.18)";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 坐标读数条
  roundedRectPath(ctx, pillX, pillY, pillW, pillH, 7);
  ctx.fillStyle = "rgba(17, 24, 39, 0.92)";
  ctx.fill();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(lines[0], pillX + 8, pillY + 4 + 7.5);
  if (lines[1]) {
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(lines[1], pillX + 8, pillY + 4 + 7.5 + 15);
  }
  ctx.restore();
}

export function CanvasView() {
  const wrapperRef = React.useRef(null);
  const canvasRef = React.useRef(null);
  const panDragRef = React.useRef(null);
  const errorDraftRef = React.useRef(null);
  const boxSelectRef = React.useRef(null);
  const drawRef = React.useRef(() => {});
  const spaceHeldRef = React.useRef(false);
  const calibDragRef = React.useRef(null);
  const hoverCalibRef = React.useRef(-1);

  const hasImage = useStore((s) => Boolean(s.image));
  const imageSize = useStore((s) => s.imageSize);
  const tool = useStore((s) => s.tool);
  const tab = useStore((s) => s.tab);

  // 直接改 canvas 的行内光标样式（空字符串时回落到 className 的光标）
  const setCanvasCursor = (cursor) => {
    const canvas = canvasRef.current;
    if (canvas && canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
  };

  const draw = () => {
    const wrapperEl = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!wrapperEl || !canvas) return;

    const dpr = window.devicePixelRatio || 1;
    const w = wrapperEl.clientWidth;
    const h = wrapperEl.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }

    const ctx = canvas.getContext("2d");
    const state = useStore.getState();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = CANVAS_BACKGROUND_COLOR;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = GRID_DOT_COLOR;
    for (let gx = 12; gx < w; gx += 24) {
      for (let gy = 12; gy < h; gy += 24) ctx.fillRect(gx, gy, 1, 1);
    }

    const image = state.image;
    if (!image) return;

    const { zoom, tx, ty } = state.view;
    const drawW = image.width * zoom;
    const drawH = image.height * zoom;
    ctx.imageSmoothingEnabled = zoom < 1;
    ctx.drawImage(image, tx, ty, drawW, drawH);
    ctx.strokeStyle = "rgba(17,24,39,0.16)";
    ctx.lineWidth = 1;
    ctx.strokeRect(tx + 0.5, ty + 0.5, drawW - 1, drawH - 1);

    const toScreen = (px, py) => imageToScreen(px, py, state.view);
    const doc = currentStep(state.history);
    // 每帧只建一次选中集合，标记点和误差棒共用，避免按点反复 new Set
    const selectedIds = new Set(state.selected);

    // 仅在校准模式显示醒目的校准点（带编号徽章、可拖动）；其他模式只留小圆点作参考，不显示序号
    const calibActive = state.tab === "calib";
    doc.calibPoints.forEach((point, index) => {
      const pos = toScreen(point.px, point.py);
      if (pos.x < -40 || pos.y < -40 || pos.x > w + 40 || pos.y > h + 40) return;
      const active =
        calibActive && (index === hoverCalibRef.current || calibDragRef.current?.index === index);
      const color = state.settings.calibColor;

      if (calibActive) {
        // 外圈柔光 + 白底圆环 + 中心点：悬停或拖动时整体放大，提示可拖动
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, active ? 13 : 10, 0, Math.PI * 2);
        ctx.fillStyle = active ? "rgba(249,115,22,0.24)" : "rgba(249,115,22,0.13)";
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, calibActive ? (active ? 7.5 : 6.5) : 5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.96)";
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = calibActive ? (active ? 2.4 : 1.8) : 1.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, calibActive ? 2.1 : 1.6, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();

      if (!calibActive) return;

      // 编号徽章：圆形序号贴在标记右上角，用字形实际包围盒把数字精确居中（只在校准模式显示）
      const label = String(index + 1);
      const bx = pos.x + 9.5;
      const by = pos.y - 9.5;
      ctx.beginPath();
      ctx.arc(bx, by, 9.8, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.98)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, by, 8.2, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.font = '700 10.5px "Microsoft YaHei UI", system-ui, sans-serif';
      const metrics = ctx.measureText(label);
      const ascent = metrics.actualBoundingBoxAscent;
      const descent = metrics.actualBoundingBoxDescent;
      const hasBox = Number.isFinite(ascent) && Number.isFinite(descent);
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(label, bx, by + (hasBox ? (ascent - descent) / 2 : 3.7));
      ctx.textAlign = "start";
    });

    if (state.settings.showMarkers) {
      doc.points.forEach((point) => {
        const pos = toScreen(point.px, point.py);
        if (pos.x < -20 || pos.y < -20 || pos.x > w + 20 || pos.y > h + 20) return;
        const isSelected = selectedIds.has(point.id);
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, isSelected ? 6 : 4.6, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, isSelected ? 4.4 : 3.1, 0, Math.PI * 2);
        ctx.fillStyle = isSelected ? SELECTED_COLOR : state.settings.markerColor;
        ctx.fill();
      });
    }

    doc.points.forEach((point) => {
      if (point.errPx == null) return;
      const center = toScreen(point.px, point.py);
      const top = toScreen(point.px, point.py - point.errPx);
      const bottom = toScreen(point.px, point.py + point.errPx);
      if (center.x < -40 || center.x > w + 40 || (top.y < -40 && bottom.y > h + 40)) return;
      ctx.strokeStyle = selectedIds.has(point.id)
        ? SELECTED_COLOR
        : state.settings.markerColor;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(center.x, top.y);
      ctx.lineTo(center.x, bottom.y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(center.x - 4.5, top.y);
      ctx.lineTo(center.x + 4.5, top.y);
      ctx.moveTo(center.x - 4.5, bottom.y);
      ctx.lineTo(center.x + 4.5, bottom.y);
      ctx.stroke();
    });

    const errorDraft = errorDraftRef.current;
    if (errorDraft?.top) {
      const top = toScreen(errorDraft.top.px, errorDraft.top.py);
      const end = state.cursor ? toScreen(state.cursor.px, state.cursor.py) : top;
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = "rgba(37,99,235,0.75)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(end.x, end.y);
      ctx.moveTo(top.x - 6, top.y);
      ctx.lineTo(top.x + 6, top.y);
      ctx.moveTo(end.x - 6, end.y);
      ctx.lineTo(end.x + 6, end.y);
      ctx.stroke();
      ctx.restore();
    }

    const box = boxSelectRef.current;
    if (box?.active) {
      const left = Math.min(box.sx, box.x);
      const top = Math.min(box.sy, box.y);
      const bw = Math.abs(box.x - box.sx);
      const bh = Math.abs(box.y - box.sy);
      ctx.save();
      ctx.fillStyle = "rgba(37,99,235,0.10)";
      ctx.fillRect(left, top, bw, bh);
      ctx.strokeStyle = "rgba(37,99,235,0.9)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(Math.round(left) + 0.5, Math.round(top) + 0.5, bw, bh);
      ctx.restore();
    }

    const cursor = state.cursor;
    if (state.settings.crosshair && cursor) {
      const pos = toScreen(cursor.px, cursor.py);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = "rgba(220,38,38,0.5)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Math.round(pos.y) + 0.5);
      ctx.lineTo(w, Math.round(pos.y) + 0.5);
      ctx.moveTo(Math.round(pos.x) + 0.5, 0);
      ctx.lineTo(Math.round(pos.x) + 0.5, h);
      ctx.stroke();
      ctx.restore();
    }

    // 像素放大镜：取点 / 误差棒 / 校准拖动时可用，平移和框选过程中隐藏
    const loupeToolAllowed =
      state.tab === "calib"
        ? state.tool !== "pan"
        : state.tool === "pick" || state.tool === "error";
    if (
      state.settings.loupe &&
      loupeToolAllowed &&
      !panDragRef.current &&
      !spaceHeldRef.current &&
      !boxSelectRef.current?.active
    ) {
      drawLoupe(ctx, state, w, h);
    }
  };
  drawRef.current = draw;

  // 订阅全局状态变化，合并到 requestAnimationFrame 重绘，避免一帧画多次
  React.useEffect(() => {
    let frameId = 0;
    const requestDraw = () => {
      if (!frameId) {
        frameId = requestAnimationFrame(() => {
          frameId = 0;
          drawRef.current();
        });
      }
    };
    const unsubscribe = useStore.subscribe(requestDraw);
    drawRef.current();
    return () => {
      unsubscribe();
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, []);

  // 窗口或侧栏尺寸变化时重绘
  React.useEffect(() => {
    const wrapperEl = wrapperRef.current;
    if (!wrapperEl) return;
    const observer = new ResizeObserver(() => drawRef.current());
    observer.observe(wrapperEl);
    return () => observer.disconnect();
  }, []);

  // 图片尺寸变化（新打开图片）时自动适应画布
  React.useEffect(() => {
    const wrapperEl = wrapperRef.current;
    if (imageSize.w && wrapperEl) {
      useStore.getState().fit(wrapperEl.clientWidth, wrapperEl.clientHeight);
    }
  }, [imageSize]);

  // 非 passive 滚轮事件：以鼠标位置为中心缩放并更新光标像素坐标
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const state = useStore.getState();
      state.zoomBy(Math.exp(-event.deltaY * 0.0016), sx, sy);
      state.setCursor(screenToImage(sx, sy, useStore.getState().view));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  // 切换工具时取消未完成的误差棒选点
  React.useEffect(() => {
    errorDraftRef.current = null;
  }, [tool]);

  // 切换模式时清掉校准点的悬停/拖动状态
  React.useEffect(() => {
    hoverCalibRef.current = -1;
    calibDragRef.current = null;
    setCanvasCursor("");
    drawRef.current();
  }, [tab]);

  // 空格按住临时平移
  React.useEffect(() => {
    const onKeyDown = (event) => {
      if (event.code === "Space") {
        spaceHeldRef.current = true;
        drawRef.current();
      }
    };
    const onKeyUp = (event) => {
      if (event.code === "Space") {
        spaceHeldRef.current = false;
        drawRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  const localPointer = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const canUseBoxSelect = (state) =>
    state.tab !== "calib" && (state.tool === "pick" || state.tool === "error");

  const handlePointerDown = (event) => {
    const state = useStore.getState();
    if (!state.image) return;
    const pos = localPointer(event);

    if (state.tool === "pan" || spaceHeldRef.current || event.button === 1) {
      panDragRef.current = {
        sx: pos.x,
        sy: pos.y,
        tx: state.view.tx,
        ty: state.view.ty,
        moved: 0,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    // 校准模式：按在已有校准点上开始拖动；按在空白处留给 pointerup 决定是否新增
    if (state.tab === "calib" && event.button === 0) {
      const hit = findCalibNearScreen(state, pos.x, pos.y, 12);
      if (hit) {
        const imgPos = screenToImage(pos.x, pos.y, state.view);
        state.endEdit();
        calibDragRef.current = {
          index: hit.index,
          offsetX: hit.point.px - imgPos.px,
          offsetY: hit.point.py - imgPos.py,
          moved: false,
        };
        hoverCalibRef.current = hit.index;
        event.currentTarget.setPointerCapture(event.pointerId);
        setCanvasCursor("grabbing");
        drawRef.current();
      }
      return;
    }

    if (event.button === 0 && canUseBoxSelect(state)) {
      boxSelectRef.current = { sx: pos.x, sy: pos.y, x: pos.x, y: pos.y, active: false };
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const handlePointerMove = (event) => {
    const state = useStore.getState();
    const pos = localPointer(event);

    const pan = panDragRef.current;
    if (pan) {
      const dx = pos.x - pan.sx;
      const dy = pos.y - pan.sy;
      pan.moved = Math.max(pan.moved, Math.abs(dx) + Math.abs(dy));
      state.setView({ ...state.view, tx: pan.tx + dx, ty: pan.ty + dy });
    }

    // 拖动校准点：更新其像素坐标（限制在图片范围内），连续拖动合并为一步历史
    const calibDrag = calibDragRef.current;
    if (calibDrag) {
      const view = useStore.getState().view;
      const imgPos = screenToImage(pos.x, pos.y, view);
      let px = imgPos.px + calibDrag.offsetX;
      let py = imgPos.py + calibDrag.offsetY;
      const image = useStore.getState().image;
      if (image) {
        px = Math.min(image.width, Math.max(0, px));
        py = Math.min(image.height, Math.max(0, py));
      }
      calibDrag.moved = true;
      state.updateCalibPoint(calibDrag.index, { px, py });
      state.setCursor({ px, py });
      drawRef.current();
      return;
    }

    const box = boxSelectRef.current;
    if (box) {
      box.x = pos.x;
      box.y = pos.y;
      if (
        !box.active &&
        Math.hypot(pos.x - box.sx, pos.y - box.sy) > MARQUEE_THRESHOLD_PX
      ) {
        box.active = true;
      }
      drawRef.current();
    }

    // 校准模式：悬停在已有校准点上显示手型光标并高亮该点
    if (state.tab === "calib" && state.image && !pan) {
      const hit = findCalibNearScreen(state, pos.x, pos.y, 12);
      const nextHover = hit ? hit.index : -1;
      if (nextHover !== hoverCalibRef.current) {
        hoverCalibRef.current = nextHover;
        drawRef.current();
      }
      setCanvasCursor(hit ? "grab" : "");
    }

    const view = useStore.getState().view;
    state.setCursor(screenToImage(pos.x, pos.y, view));
  };

  const handlePointerUp = (event) => {
    const state = useStore.getState();
    const pos = localPointer(event);
    const wasPanning = Boolean(panDragRef.current);
    const box = boxSelectRef.current;
    const calibDrag = calibDragRef.current;
    panDragRef.current = null;
    boxSelectRef.current = null;
    calibDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (box) drawRef.current();

    // 结束校准点拖动：有移动才收尾历史，点已有标记不新增校准点
    if (calibDrag) {
      if (calibDrag.moved) state.endEdit();
      setCanvasCursor("grab");
      drawRef.current();
      return;
    }
    if (wasPanning) return;

    // 框选数据点
    if (box?.active) {
      const left = Math.min(box.sx, box.x);
      const right = Math.max(box.sx, box.x);
      const top = Math.min(box.sy, box.y);
      const bottom = Math.max(box.sy, box.y);
      const hitIds = currentStep(state.history)
        .points.filter((point) => {
          const p = imageToScreen(point.px, point.py, state.view);
          return p.x >= left && p.x <= right && p.y >= top && p.y <= bottom;
        })
        .map((point) => point.id);
      state.select(event.shiftKey ? [...new Set([...state.selected, ...hitIds])] : hitIds);
      return;
    }

    if (event.button !== 0) return;
    const { px, py } = screenToImage(pos.x, pos.y, state.view);

    // 校准模式：点空白处放置校准点，放满 3 个后自动停止新增
    if (state.tab === "calib") {
      const count = currentStep(state.history).calibPoints.length;
      if (count >= CALIB_POINT_COUNT) {
        state.notify("3 个校准点已放满，可在图上拖动标记或在右侧改坐标");
        return;
      }
      state.addCalibPoint(px, py);
      if (
        currentStep(useStore.getState().history).calibPoints.length >= CALIB_POINT_COUNT
      ) {
        state.notify(
          `3 个校准点已放好：填实际坐标，可「一键拉直」；按 ${shortcutLabel(state.shortcuts?.toolPick ?? "V", false)} 切回取点`,
        );
      }
      return;
    }

    // 误差棒模式：选中数据点后依次点上下两端
    if (state.tool === "error") {
      const hit = findPointNearScreen(state, pos.x, pos.y, 9);
      if (!errorDraftRef.current) {
        if (!hit) {
          state.notify("先点选一个数据点，再标它的误差棒上下端");
          return;
        }
        errorDraftRef.current = { id: hit.id };
        state.select([hit.id]);
        state.notify("已选中该点，请点误差棒的上端");
        return;
      }
      if (hit && hit.id !== errorDraftRef.current.id) {
        errorDraftRef.current = { id: hit.id };
        state.select([hit.id]);
        state.notify("已切换目标点，请点误差棒的上端");
        return;
      }
      const draft = errorDraftRef.current;
      if (!draft.top) {
        draft.top = { px, py };
        state.notify("再点误差棒的下端");
        return;
      }

      const halfLenPx = Math.abs(py - draft.top.py) / 2;
      const targetId = draft.id;
      errorDraftRef.current = null;
      if (!(halfLenPx > 0.5)) {
        state.notify("上下端太近，请重新标一次", "error");
        return;
      }
      state.setPointError(targetId, halfLenPx);
      const updatedPoint = currentStep(useStore.getState().history).points.find(
        (p) => p.id === targetId,
      );
      const errLabel = useStore.getState().settings.errKind.toUpperCase();
      state.notify(
        updatedPoint?.err != null
          ? `已记录 ±${errLabel} = ${formatNumber(updatedPoint.err)}`
          : "已记录误差棒",
      );
      return;
    }

    if (state.tool !== "pick") return;
    const hit = findPointNearScreen(state, pos.x, pos.y, 7);
    if (hit) {
      state.select(event.shiftKey ? [...new Set([...state.selected, hit.id])] : [hit.id]);
      return;
    }
    state.addPoint(px, py);
  };

  return (
    <div
      ref={wrapperRef}
      id={CANVAS_BOX_ID}
      className="relative min-w-0 flex-1 overflow-hidden"
    >
      <canvas
        ref={canvasRef}
        className={
          hasImage
            ? tab !== "calib" && tool === "pan"
              ? "cursor-grab"
              : "cursor-crosshair"
            : ""
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          if (!panDragRef.current && !boxSelectRef.current?.active) {
            useStore.getState().setCursor(null);
          }
          hoverCalibRef.current = -1;
          setCanvasCursor("");
          drawRef.current();
        }}
      />
      {!hasImage && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="pointer-events-auto flex w-72 flex-col items-center gap-3 rounded-xl border border-line bg-panel/95 px-6 py-7 shadow-sm backdrop-blur">
            <Icon name="image" size={34} className="text-muted/60" />
            <div className="text-center">
              <div className="text-sm font-medium text-ink">打开一张图表图片</div>
              <div className="mt-1 text-2xs leading-4 text-muted">
                支持 PNG / JPG / BMP / TIFF / WebP
                <br />
                可直接把文件拖进来，或按 Ctrl+V 粘贴截图
              </div>
            </div>
            <button
              className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-medium text-white transition-colors hover:bg-accent/90"
              onClick={() => void openImageFromDialog()}
            >
              <Icon name="open" size={15} />
              选择图片
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
