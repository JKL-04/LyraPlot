import test from "node:test";
import assert from "node:assert/strict";
import {
  CALIB_POINT_COUNT,
  currentStep,
  imageToScreen,
  screenToImage,
  serializeProject,
} from "../src/model.js";
import {
  useStore,
  MIN_ZOOM,
  MAX_ZOOM,
  ZOOM_STEP,
} from "../src/store/useStore.js";
import { getCanvasBoxSize } from "../src/lib/canvasDom.js";

function mockImageBitmap(width = 640, height = 400) {
  globalThis.createImageBitmap = async () => ({
    width,
    height,
    close() {},
  });
}

function resetStoreForTest() {
  useStore.setState({
    history: { steps: [{ calibPoints: [], points: [], plotType: "linear" }], index: 0, lastKey: "", lastAt: 0 },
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
    settings: { crosshair: true, markerColor: "#2563eb", calibColor: "#f97316", showMarkers: true, loupe: true, errKind: "se" },
    tab: "data",
    helpOpen: false,
    helpSection: "start",
    toast: null,
  });
}

test("屏幕与图片像素坐标互转可逆", () => {
  const view = { zoom: 2.5, tx: 30, ty: -40 };
  const screen = imageToScreen(100, 60, view);
  assert.deepEqual(screen, { x: 280, y: 110 });
  const back = screenToImage(screen.x, screen.y, view);
  assert.ok(Math.abs(back.px - 100) < 1e-12 && Math.abs(back.py - 60) < 1e-12);
});

test("缩放常数与工具栏/快捷键保持一致", () => {
  assert.equal(ZOOM_STEP, 1.4);
  assert.equal(1 / ZOOM_STEP, 0.7142857142857143);
  assert.equal(MIN_ZOOM, 0.02);
  assert.equal(MAX_ZOOM, 32);
});

test("getCanvasBoxSize 在画布未挂载时使用兜底尺寸，挂载后返回真实尺寸", () => {
  const origDocument = globalThis.document;
  globalThis.document = {
    getElementById: (id) =>
      id === "canvas-box" ? { getBoundingClientRect: () => ({ width: 1104, height: 824 }) } : null,
  };
  try {
    assert.deepEqual(getCanvasBoxSize(), { w: 1104, h: 824 });
    globalThis.document = { getElementById: () => null };
    assert.deepEqual(getCanvasBoxSize(), { w: 800, h: 600 });
  } finally {
    if (origDocument === undefined) delete globalThis.document;
    else globalThis.document = origDocument;
  }
});

test("store：未校准禁止取数据点；校准后取点、误差棒、撤销重做与保存标记联动", async () => {
  resetStoreForTest();
  mockImageBitmap();
  await useStore.getState().loadImage({ name: "demo.png", bytes: new Uint8Array([1, 2, 3]), path: "C:/demo.png" });
  assert.equal(useStore.getState().dirty, true);
  assert.equal(useStore.getState().model, null);
  assert.equal(useStore.getState().tab, "calib");

  // 未校准时 addPoint 只提示，不加数据点
  useStore.getState().addPoint(10, 10);
  assert.equal(useStore.getState().history.steps[useStore.getState().history.index].points.length, 0);
  assert.equal(useStore.getState().toast.text, "先做三点校准，再取数据点");

  // 加 3 个校准点并填值（先结束合并避免同 key 合并）
  const s = useStore.getState();
  s.setTab("calib");
  s.addCalibPoint(10, 100);
  s.endEdit();
  s.addCalibPoint(110, 100);
  s.endEdit();
  s.addCalibPoint(10, 200);
  s.endEdit();

  const c = useStore.getState();
  c.updateCalibPoint(0, { dx: 0, dy: 10 });
  c.updateCalibPoint(1, { dx: 10, dy: 10 });
  c.updateCalibPoint(2, { dx: 0, dy: 0 });
  c.endEdit();

  const model = useStore.getState().model;
  assert.ok(model && Math.abs(model.rms) < 1e-9, "model fitted");

  // 切到取点工具取 1 个点 (60,150) -> x=5, y=5
  useStore.getState().setTab("data");
  useStore.getState().addPoint(60, 150);
  let st = useStore.getState();
  let points = st.history.steps[st.history.index].points;
  assert.equal(points.length, 1);
  assert.ok(Math.abs(points[0].x - 5) < 1e-9 && Math.abs(points[0].y - 5) < 1e-9);

  // 设置误差棒像素长度 5 -> err=0.5
  useStore.getState().setPointError(points[0].id, 5);
  useStore.getState().endEdit();
  st = useStore.getState();
  points = st.history.steps[st.history.index].points;
  assert.ok(Math.abs(points[0].err - 0.5) < 1e-9);

  // 选中后删除选中点 -> 点数变 0 且 selected 被清理
  useStore.getState().select([points[0].id]);
  useStore.getState().removePoints(useStore.getState().selected);
  st = useStore.getState();
  assert.equal(st.history.steps[st.history.index].points.length, 0);
  assert.deepEqual(st.selected, []);

  // 撤销两步（恢复删除 -> 再恢复点到带误差状态 -> 再撤销到有点无误差）
  useStore.getState().undo();
  assert.equal(useStore.getState().history.steps[useStore.getState().history.index].points.length, 1);
  useStore.getState().undo();
  useStore.getState().redo();
  st = useStore.getState();
  assert.equal(st.history.steps[st.history.index].points.length, 1);

  // 标记已保存后 dirty 清零，再改内容又变脏
  useStore.getState().markSaved("C:/demo.pdproj");
  assert.equal(useStore.getState().dirty, false);
  useStore.getState().addPoint(70, 140);
  assert.equal(useStore.getState().dirty, true);
});

test("store：工程导出打包后在 store 中通过 loadProject 还原为干净状态", async () => {
  resetStoreForTest();
  mockImageBitmap(800, 600);
  const imageBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  await useStore.getState().loadImage({ name: "p.png", bytes: imageBytes });
  useStore.getState().setTab("calib");
  useStore.getState().addCalibPoint(10, 100);
  useStore.getState().endEdit();
  useStore.getState().addCalibPoint(110, 100);
  useStore.getState().endEdit();
  useStore.getState().addCalibPoint(10, 200);
  useStore.getState().endEdit();
  useStore.getState().updateCalibPoint(0, { dx: 0, dy: 10 });
  useStore.getState().updateCalibPoint(1, { dx: 10, dy: 10 });
  useStore.getState().updateCalibPoint(2, { dx: 0, dy: 0 });
  useStore.getState().endEdit();
  useStore.getState().setTab("data");
  useStore.getState().addPoint(60, 150);
  useStore.getState().endEdit();

  const st = useStore.getState();
  const tar = serializeProject(
    {
      doc: st.history.steps[st.history.index],
      image: { name: st.fileName, bytes: st.imageBytes, path: st.filePath },
      view: st.view,
      settings: st.settings,
    },
    "p",
  );
  assert.ok(tar.length > 0);

  resetStoreForTest();
  // parse via model.js
  const { parseProjectFile } = await import("../src/model.js");
  const parsed = parseProjectFile(tar);
  assert.equal(parsed.ok, true);
  const ok = await useStore.getState().loadProject({
    doc: parsed.payload.doc,
    image: parsed.payload.image,
    projectPath: "C:/p.pdproj",
    view: parsed.payload.view,
    settings: parsed.payload.settings,
  });
  assert.equal(ok, true);
  const after = useStore.getState();
  assert.equal(after.dirty, false);
  assert.equal(after.projectPath, "C:/p.pdproj");
  assert.equal(after.tab, "data");
  assert.ok(after.model);
  assert.equal(after.history.steps.length, 1);
  assert.equal(after.history.steps[0].points.length, 1);
});

test("store：缩放范围夹在 MIN_ZOOM 与 MAX_ZOOM 之间且围绕锚点不偏移", () => {
  resetStoreForTest();
  useStore.setState({ view: { zoom: 1, tx: 0, ty: 0 } });
  const anchor = { x: 200, y: 150 };
  useStore.getState().zoomBy(2, anchor.x, anchor.y);
  const v = useStore.getState().view;
  assert.equal(v.zoom, 2);
  assert.equal(v.tx, 200 - 200 * 2);
  assert.equal(v.ty, 150 - 150 * 2);

  useStore.getState().zoomBy(1e6, anchor.x, anchor.y);
  assert.equal(useStore.getState().view.zoom, MAX_ZOOM);
  useStore.getState().zoomBy(1e-9, anchor.x, anchor.y);
  assert.equal(useStore.getState().view.zoom, MIN_ZOOM);
});

test("store：校准点固定 3 个（第 4 个被拒绝），像素坐标可直接修改并触发重算", async () => {
  resetStoreForTest();
  mockImageBitmap();
  await useStore.getState().loadImage({ name: "demo.png", bytes: new Uint8Array([1, 2, 3]) });
  assert.equal(useStore.getState().addCalibPoint(10, 100), true);
  assert.equal(useStore.getState().addCalibPoint(110, 100), true);
  assert.equal(useStore.getState().addCalibPoint(10, 200), true);
  assert.equal(useStore.getState().addCalibPoint(50, 50), false);
  assert.equal(currentStep(useStore.getState().history).calibPoints.length, CALIB_POINT_COUNT);

  useStore.getState().updateCalibPoint(0, { dx: 0, dy: 10 });
  useStore.getState().updateCalibPoint(1, { dx: 10, dy: 10 });
  useStore.getState().updateCalibPoint(2, { dx: 0, dy: 0 });
  useStore.getState().endEdit();
  const before = useStore.getState().model;
  assert.ok(before);
  assert.ok(Math.abs(before.affine.a - 0.1) < 1e-9);

  // 改第 1 个点的像素 X（10 -> 20）后拟合结果立即变化
  useStore.getState().updateCalibPoint(0, { px: 20 });
  useStore.getState().endEdit();
  const after = useStore.getState().model;
  assert.ok(after);
  assert.notEqual(after.affine.a, before.affine.a);
  assert.equal(currentStep(useStore.getState().history).calibPoints[0].px, 20);
});

test("store：orthogonalizeCalib 自动直角拉直并可单步撤销，重复调用不再产生历史", async () => {
  resetStoreForTest();
  mockImageBitmap();
  await useStore.getState().loadImage({ name: "demo.png", bytes: new Uint8Array([1, 2, 3]) });
  useStore.getState().addCalibPoint(132, 352);
  useStore.getState().addCalibPoint(534, 360);
  useStore.getState().addCalibPoint(120, 92);
  useStore.getState().endEdit();

  const result = useStore.getState().orthogonalizeCalib();
  assert.equal(result.ok, true);
  assert.equal(result.cornerIndex, 0);
  assert.equal(result.horizontalIndex, 1);
  assert.equal(result.verticalIndex, 2);
  assert.equal(result.changes.length, 2);
  let pts = currentStep(useStore.getState().history).calibPoints;
  assert.equal(pts[0].px, 132);
  assert.equal(pts[0].py, 352);
  assert.equal(pts[1].py, 352);
  assert.equal(pts[1].px, 534);
  assert.equal(pts[2].px, 132);
  assert.equal(pts[2].py, 92);

  // 已经对齐时不再产生历史，返回 changes 为空
  const again = useStore.getState().orthogonalizeCalib();
  assert.equal(again.ok, true);
  assert.equal(again.changes.length, 0);

  // 单步撤销回到拉直前
  useStore.getState().undo();
  pts = currentStep(useStore.getState().history).calibPoints;
  assert.equal(pts[1].py, 360);
  assert.equal(pts[2].px, 120);

  // 点数不足或三点共线返回失败
  resetStoreForTest();
  useStore.getState().addCalibPoint(10, 10);
  useStore.getState().addCalibPoint(100, 10);
  assert.equal(useStore.getState().orthogonalizeCalib().ok, false);
  useStore.getState().addCalibPoint(200, 10);
  assert.equal(useStore.getState().orthogonalizeCalib().ok, false);
});

test("store：loadProject 会把超过 3 个的校准点截断为 3 个", async () => {
  resetStoreForTest();
  mockImageBitmap(640, 400);
  const ok = await useStore.getState().loadProject({
    doc: {
      calibPoints: [
        { px: 10, py: 100, dx: 0, dy: 10 },
        { px: 110, py: 100, dx: 10, dy: 10 },
        { px: 10, py: 200, dx: 0, dy: 0 },
        { px: 120, py: 200, dx: 10, dy: 0 },
      ],
      points: [],
      plotType: "linear",
    },
    image: { name: "p.png", bytes: new Uint8Array([1, 2, 3]) },
    projectPath: "C:/p.pdproj",
  });
  assert.equal(ok, true);
  assert.equal(currentStep(useStore.getState().history).calibPoints.length, 3);
});

test("actions：Ctrl+V 粘贴图片生成规范文件名并载入 store", async () => {
  const { buildPastedImageName, loadPastedImageBlob } = await import("../src/session/actions.js");
  assert.equal(
    buildPastedImageName("image/png", new Date(2026, 11, 28, 19, 55, 12)),
    "剪贴板图片-20261228-195512.png",
  );
  assert.equal(
    buildPastedImageName("image/jpeg", new Date(2026, 0, 2, 3, 4, 5)),
    "剪贴板图片-20260102-030405.jpg",
  );
  assert.equal(buildPastedImageName("image/unknown").endsWith(".png"), true);

  resetStoreForTest();
  mockImageBitmap(320, 240);
  const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: "image/png" });
  const ok = await loadPastedImageBlob(blob);
  assert.equal(ok, true);
  const st = useStore.getState();
  assert.match(st.fileName, /^剪贴板图片-\d{8}-\d{6}\.png$/);
  assert.equal(st.imageSize.w, 320);
  assert.equal(st.imageSize.h, 240);
  assert.equal(st.dirty, true);
});
