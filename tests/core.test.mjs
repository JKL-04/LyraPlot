import test from "node:test";
import assert from "node:assert/strict";
import {
  createHistory,
  currentStep,
  canUndo,
  canRedo,
  pushHistory,
  undoHistory,
  redoHistory,
  breakHistoryCoalescing,
  formatNumber,
  recomputePoints,
  applyCalibration,
  docFingerprint,
  sameDoc,
  serializeProject,
  parseProjectFile,
  sanitizeFileName,
  PROJECT_EXT,
  CALIB_POINT_COUNT,
  orthogonalizeCalibPoints,
} from "../src/model.js";
import { buildCsvText } from "../src/export/csv.js";
import { cx } from "../src/lib/cx.js";

test("cx 样式类名拼接：字符串、数组、条件对象与空值", () => {
  assert.equal(cx("a", false, null, undefined, ["b", ["c"]], { d: true, e: false }), "a b c d");
  assert.equal(cx(), "");
  assert.equal(cx("x", 0, "", "y"), "x y");
});

test("历史栈：撤销/重做、700ms 内同键连续操作合并、超出 100 步截断", () => {
  let h = createHistory({ v: 0 });
  assert.equal(currentStep(h).v, 0);
  assert.equal(canUndo(h), false);
  assert.equal(canRedo(h), false);

  h = pushHistory(h, { v: 1 }, { key: "k", now: 1000 });
  h = pushHistory(h, { v: 2 }, { key: "k", now: 1500 }); // 500ms 内同 key -> 合并
  assert.equal(currentStep(h).v, 2);
  assert.equal(h.steps.length, 2);
  h = pushHistory(h, { v: 3 }, { key: "k", now: 3000 }); // 超过 700ms -> 新步
  assert.equal(h.steps.length, 3);

  h = undoHistory(h);
  assert.equal(currentStep(h).v, 2);
  assert.equal(canRedo(h), true);
  h = redoHistory(h);
  assert.equal(currentStep(h).v, 3);
  assert.equal(h.lastKey, "");

  // 超过 100 步后保持 100 步上限
  for (let i = 0; i < 150; i++) h = pushHistory(h, { v: 10 + i }, { now: 10000 + i * 1000 });
  assert.equal(h.steps.length, 100);
});

test("数值格式化 formatNumber", () => {
  assert.equal(formatNumber(NaN), "—");
  assert.equal(formatNumber(0), "0");
  assert.equal(formatNumber(1234567), "1.235e+6");
  assert.equal(formatNumber(0.00001), "1.000e-5");
  assert.equal(formatNumber(1.23456789), "1.23457");
});

test("线性三点标定、数据点重算与误差棒换算", () => {
  const calibPoints = [
    { px: 10, py: 100, dx: 0, dy: 10 },
    { px: 110, py: 100, dx: 10, dy: 10 },
    { px: 10, py: 200, dx: 0, dy: 0 },
  ];
  const doc = {
    calibPoints,
    points: [{ id: 1, px: 60, py: 150, errPx: 5 }],
    plotType: "linear",
  };
  const { model, points } = recomputePoints(doc);
  assert.ok(model);
  assert.ok(Math.abs(model.rms) < 1e-9);
  assert.ok(Math.abs(points[0].x - 5) < 1e-9);
  assert.ok(Math.abs(points[0].y - 5) < 1e-9);
  assert.ok(Math.abs(points[0].err - 0.5) < 1e-9);
  assert.ok(Math.abs(applyCalibration(model, 60, 150).y - 5) < 1e-9);

  // 对数轴：非正真实坐标无法取对数 -> 拟合失败返回 null
  const badLog = recomputePoints({
    calibPoints: [
      { px: 0, py: 0, dx: 1, dy: -5 },
      { px: 10, py: 0, dx: 10, dy: 10 },
      { px: 0, py: 10, dx: 100, dy: 100 },
    ],
    points: [],
    plotType: "loglog",
  });
  assert.equal(badLog.model, null);

  // 指纹相同则 sameDoc 为真
  assert.equal(sameDoc(doc, { ...doc, points: doc.points.map((p) => ({ ...p })) }), true);
  assert.equal(docFingerprint(doc).includes("linear"), true);
});

test("fitCalibration：真实坐标全 0 或共线时返回 null，填入有效坐标后才算已校准", () => {
  const basePoints = [
    { px: 10, py: 100 },
    { px: 110, py: 100 },
    { px: 10, py: 200 },
  ];
  // 刚点完 3 个点、实际坐标还没填（全是 0）→ 不应算已校准
  const zeros = recomputePoints({
    calibPoints: basePoints.map((p) => ({ ...p, dx: 0, dy: 0 })),
    points: [],
    plotType: "linear",
  });
  assert.equal(zeros.model, null);

  // 三个实际坐标在同一条直线上 → 无法确定二维换算，也不算已校准
  const collinear = recomputePoints({
    calibPoints: [
      { ...basePoints[0], dx: 1, dy: 1 },
      { ...basePoints[1], dx: 2, dy: 2 },
      { ...basePoints[2], dx: 3, dy: 3 },
    ],
    points: [],
    plotType: "linear",
  });
  assert.equal(collinear.model, null);

  // 很小的正常坐标依然可以拟合（不能误伤小数值）
  const small = recomputePoints({
    calibPoints: [
      { ...basePoints[0], dx: 0, dy: 0 },
      { ...basePoints[1], dx: 0.00001, dy: 0 },
      { ...basePoints[2], dx: 0, dy: 0.00001 },
    ],
    points: [],
    plotType: "linear",
  });
  assert.ok(small.model);
});

test(".pdproj 工程文件打包与解包往返、文件头标识与坏数据提示", () => {
  const imageBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  const tarBytes = serializeProject(
    {
      doc: {
        calibPoints: [
          { px: 10, py: 100, dx: 0, dy: 10 },
          { px: 110, py: 100, dx: 10, dy: 10 },
          { px: 10, py: 200, dx: 0, dy: 0 },
        ],
        points: [{ id: 7, px: 60, py: 150, errPx: 5 }],
        plotType: "linear",
      },
      image: { name: "chart 1.png", path: "C:/test/chart 1.png", bytes: imageBytes },
      view: { zoom: 1.5, tx: 10, ty: 20 },
      settings: { crosshair: true, showMarkers: true, markerColor: "#ff0000", loupe: false },
    },
    "测试工程",
  );
  assert.ok(tarBytes instanceof Uint8Array);
  assert.equal(tarBytes.length % 512, 0);
  assert.equal(PROJECT_EXT, "pdproj");

  const parsed = parseProjectFile(tarBytes);
  assert.equal(parsed.ok, true);
  assert.deepEqual(Array.from(parsed.payload.image.bytes), Array.from(imageBytes));
  assert.equal(parsed.payload.doc.points.length, 1);
  assert.equal(parsed.payload.doc.points[0].id, 7);
  assert.equal(parsed.payload.doc.points[0].errPx, 5);
  assert.equal(parsed.payload.settings.loupe, false);

  // 非本软件 tar 包拒绝打开
  const notProject = parseProjectFile(new Uint8Array(1024));
  assert.equal(notProject.ok, false);
  assert.equal(typeof notProject.error, "string");

  assert.equal(sanitizeFileName("a/b:c*d?e"), "a_b_c_d_e");
});

test("CSV 文本生成：CRLF 换行、表头误差标识、无效数值留空、10 位有效数字", () => {
  const csv = buildCsvText(
    [
      { x: 1.234567890123, y: 2, err: 0.5, px: 100, py: 200 },
      { x: NaN, y: undefined, err: null, px: 5, py: 6 },
    ],
    "SD",
  );
  const lines = csv.split("\r\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[0], "#,X,Y,±SD,像素X,像素Y");
  assert.equal(lines[1], "1,1.23456789,2,0.5,100,200");
  assert.equal(lines[2], "2,,,,5,6");
});

test("orthogonalizeCalibPoints：自动识别直角顶点并拉直，不依赖点击顺序，重复执行无副作用", () => {
  // 模拟手点带一点抖动：点 1 左下（直角）、点 2 右下（略低）、点 3 左上（略左）
  const points = [
    { px: 132, py: 352, dx: 0, dy: 0 },
    { px: 534, py: 360, dx: 10, dy: 0 },
    { px: 120, py: 92, dx: 0, dy: 10 },
  ];
  const result = orthogonalizeCalibPoints(points);
  assert.ok(result);
  assert.equal(result.cornerIndex, 0);
  assert.equal(result.horizontalIndex, 1);
  assert.equal(result.verticalIndex, 2);
  assert.equal(result.points[0], points[0]);
  assert.equal(result.points[1].px, 534);
  assert.equal(result.points[1].py, 352); // 点 2 留在右下角，不会被甩到右上角
  assert.equal(result.points[2].px, 132);
  assert.equal(result.points[2].py, 92);
  assert.deepEqual(result.changes, [
    { index: 1, axis: "y" },
    { index: 2, axis: "x" },
  ]);
  assert.equal(points[1].py, 360); // 不改原数组
  assert.equal(points[2].px, 120);

  // 点顺序打乱（直角点在索引 1）也能识别，且不会让两个点重叠
  const reordered = [points[1], points[0], points[2]];
  const r2 = orthogonalizeCalibPoints(reordered);
  assert.ok(r2);
  assert.equal(r2.cornerIndex, 1);
  assert.equal(r2.points[0].py, 352);
  assert.equal(r2.points[0].px, 534);
  assert.equal(r2.points[2].px, 132);
  assert.equal(r2.points[2].py, 92);
  assert.equal(r2.points[1].px, 132);
  assert.equal(r2.points[1].py, 352);

  // 已经对齐后再执行：无变化；不足 3 个点或三点共线返回 null
  const again = orthogonalizeCalibPoints(result.points);
  assert.deepEqual(again.changes, []);
  assert.equal(again.cornerIndex, 0);
  assert.equal(orthogonalizeCalibPoints(points.slice(0, 2)), null);
  assert.equal(
    orthogonalizeCalibPoints([
      { px: 0, py: 0 },
      { px: 10, py: 10 },
      { px: 20, py: 20 },
    ]),
    null,
  );
});

test("CALIB_POINT_COUNT 为 3；打开超过 3 个校准点的旧工程会截断并给出提示", () => {
  assert.equal(CALIB_POINT_COUNT, 3);
  const imageBytes = new Uint8Array([1, 2, 3, 4]);
  const tarBytes = serializeProject(
    {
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
      image: { name: "chart.png", bytes: imageBytes },
    },
    "legacy",
  );
  const parsed = parseProjectFile(tarBytes);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.payload.doc.calibPoints.length, 3);
  assert.ok(parsed.warnings.some((w) => w.includes("校准点超过 3 个")));
});
