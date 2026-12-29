// LyraPlot 核心业务纯逻辑模块（无 DOM / React / Tauri 依赖，可单独运行单元测试）
// 负责：历史栈（撤销/重做与连续操作合并）、坐标轴标定换算（线性 / Y 半对数 / 双对数）、
// 误差棒换算、数值格式化、工程文件（.pdproj / tar）打包与解包校验。

// LyraPlot 核心业务纯逻辑模块（从原程序恢复，逻辑与原 0.3.0 版本一致）
// 包含：撤销/重做历史栈、数值格式化、坐标轴标定与换算（线性/对数）、工程文件（.pdproj/.tar）解析与校验。
// 本文件不依赖 DOM 或 React，便于单独测试。

const MAX_HISTORY_STEPS = 100,
  HISTORY_COALESCE_MS = 700,
  CALIB_POINT_COUNT = 3,
  createHistory = (initialState) => ({
    steps: [initialState],
    index: 0,
    lastKey: "",
    lastAt: 0,
  }),
  currentStep = (history) => history.steps[history.index],
  canUndo = (history) => history.index > 0,
  canRedo = (history) => history.index < history.steps.length - 1;
function pushHistory(history, nextState, options = {}) {
  const n = options.now ?? Date.now(),
    i = options.equals;
  if (i && i(currentStep(history), nextState)) return history;
  const a = options.key ?? "";
  if (
    a &&
    a === history.lastKey &&
    n - history.lastAt < HISTORY_COALESCE_MS &&
    history.index > 0
  ) {
    const o = history.steps.slice();
    o[history.index] = nextState;
    return {
      ...history,
      steps: o,
      lastAt: n,
    };
  }
  let s = history.steps.slice(0, history.index + 1);
  s.push(nextState);
  let l = s.length - 1;
  if (s.length > MAX_HISTORY_STEPS) {
    const o = s.length - MAX_HISTORY_STEPS;
    s = s.slice(o);
    l -= o;
  }
  return {
    steps: s,
    index: l,
    lastKey: a,
    lastAt: n,
  };
}
function undoHistory(history) {
  return canUndo(history)
    ? {
        ...history,
        index: history.index - 1,
        lastKey: "",
        lastAt: 0,
      }
    : history;
}
function redoHistory(history) {
  return canRedo(history)
    ? {
        ...history,
        index: history.index + 1,
        lastKey: "",
        lastAt: 0,
      }
    : history;
}
function breakHistoryCoalescing(history) {
  return history.lastKey
    ? {
        ...history,
        lastKey: "",
        lastAt: 0,
      }
    : history;
}
const resetHistory = (state) => createHistory(state);
function formatNumber(value, precision = 6) {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "0";
  const r = Math.abs(value);
  return r >= 1e6 || r < 1e-4
    ? value.toExponential(3)
    : String(Number(value.toPrecision(precision)));
}
const formatInt = (value) => (Number.isFinite(value) ? String(Math.round(value)) : "—"),
  stripExtension = (filename) => filename.replace(/\.[^.]+$/, "") || "data",
  toForwardSlashes = (filePath) => filePath.replace(/\\/g, "/"),
  baseName = (filePath) => {
    const t = toForwardSlashes(filePath),
      r = t.lastIndexOf("/");
    return r < 0 ? t : t.slice(r + 1);
  },
  isLogX = (plotType) => plotType === "loglog",
  isLogY = (plotType) => plotType !== "linear";
function solveLinear3x3(matrix, rhs) {
  const r = matrix.map((i, a) => [...i, rhs[a]]);
  for (let i = 0; i < 3; i++) {
    let a = i;
    for (let s = i + 1; s < 3; s++)
      if (Math.abs(r[s][i]) > Math.abs(r[a][i])) {
        a = s;
      }
    if (Math.abs(r[a][i]) < 1e-12) return null;
    [r[i], r[a]] = [r[a], r[i]];
    for (let s = i + 1; s < 3; s++) {
      const l = r[s][i] / r[i][i];
      for (let o = i; o < 4; o++) r[s][o] -= l * r[i][o];
    }
  }
  const n = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let a = r[i][3];
    for (let s = i + 1; s < 3; s++) a -= r[i][s] * n[s];
    n[i] = a / r[i][i];
  }
  return n;
}
// 用至少 3 个校准点 {px, py, dx, dy} 拟合二维仿射变换（最小二乘），支持线性、Y半对数（semilog）、双对数（loglog）；返回 { affine, logX, logY, rms }。
function fitCalibration(points, plotType) {
  if (points.length < CALIB_POINT_COUNT) return null;
  const r = isLogX(plotType),
    n = isLogY(plotType),
    i = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ],
    a = [0, 0, 0],
    s = [0, 0, 0];
  const real = [];
  for (const c of points) {
    const h = [c.px, c.py, 1],
      d = r ? Math.log10(c.dx) : c.dx,
      g = n ? Math.log10(c.dy) : c.dy;
    if (!Number.isFinite(d) || !Number.isFinite(g)) return null;
    real.push([d, g]);
    for (let p = 0; p < 3; p++) {
      for (let y = 0; y < 3; y++) i[p][y] += h[p] * h[y];
      a[p] += h[p] * d;
      s[p] += h[p] * g;
    }
  }
  // 真实坐标（对数轴先取对数）必须能张成二维平面：全部重合或共线时无法确定换算关系
  const [ox, oy] = real[0];
  let maxArea = 0;
  let span = 0;
  for (const [rx, ry] of real) {
    span = Math.max(span, Math.abs(rx - ox), Math.abs(ry - oy));
  }
  for (let p = 1; p < real.length; p++) {
    for (let q = p + 1; q < real.length; q++) {
      const area = Math.abs(
        (real[p][0] - ox) * (real[q][1] - oy) -
          (real[p][1] - oy) * (real[q][0] - ox),
      );
      if (area > maxArea) maxArea = area;
    }
  }
  if (span === 0 || maxArea <= span * span * 1e-10) return null;
  const l = solveLinear3x3(i, a),
    o = solveLinear3x3(i, s);
  if (!l || !o) return null;
  const u = {
    a: l[0],
    b: l[1],
    c: l[2],
    d: o[0],
    e: o[1],
    f: o[2],
  };
  let f = 0;
  for (const c of points) {
    const h = r ? Math.log10(c.dx) : c.dx,
      d = n ? Math.log10(c.dy) : c.dy,
      g = u.a * c.px + u.b * c.py + u.c - h,
      p = u.d * c.px + u.e * c.py + u.f - d;
    f += g * g + p * p;
  }
  return {
    affine: u,
    logX: r,
    logY: n,
    rms: Math.sqrt(f / points.length),
  };
}
function applyCalibration(model, px, py) {
  const { a: n, b: i, c: a, d: s, e: l, f: o } = model.affine,
    u = n * px + i * py + a,
    f = s * px + l * py + o;
  return {
    x: model.logX ? 10 ** u : u,
    y: model.logY ? 10 ** f : f,
  };
}
function axisAngleDeg(model) {
  const { a: t, b: r, d: n, e: i } = model.affine,
    a = t * i - r * n;
  if (Math.abs(a) < 1e-12) return 0;
  const s = i / a,
    l = -n / a;
  return (Math.atan2(-l, s) * 180) / Math.PI;
}
// 三点直角拉直：自动找出三个点里最像直角顶点的那个（使其余两点贴齐水平 / 垂直线的总位移最小），
// 再把另外两个点分别贴齐它的水平线（py 相同）和垂直线（px 相同）。
// 返回 { points, changes, cornerIndex, horizontalIndex, verticalIndex, cost }；不足 3 个点或三点共线返回 null。
// 不依赖点的点击顺序，重复执行结果稳定（已对齐时 changes 为空）。
function orthogonalizeCalibPoints(points) {
  if (points.length < 3) return null;
  const pts = points.slice(0, 3);
  const span = Math.max(
    Math.abs(pts[1].px - pts[0].px),
    Math.abs(pts[1].py - pts[0].py),
    Math.abs(pts[2].px - pts[0].px),
    Math.abs(pts[2].py - pts[0].py),
    Math.abs(pts[2].px - pts[1].px),
    Math.abs(pts[2].py - pts[1].py),
  );
  const area = Math.abs(
    (pts[1].px - pts[0].px) * (pts[2].py - pts[0].py) -
      (pts[1].py - pts[0].py) * (pts[2].px - pts[0].px),
  );
  if (span === 0 || area <= span * span * 1e-6) return null;

  let best = null;
  for (let corner = 0; corner < 3; corner++) {
    const i = (corner + 1) % 3;
    const j = (corner + 2) % 3;
    // 方案 1：i 贴水平（改 py），j 贴垂直（改 px）
    const cost1 = Math.abs(pts[i].py - pts[corner].py) + Math.abs(pts[j].px - pts[corner].px);
    // 方案 2：i 贴垂直（改 px），j 贴水平（改 py）
    const cost2 = Math.abs(pts[i].px - pts[corner].px) + Math.abs(pts[j].py - pts[corner].py);
    const candidate =
      cost1 <= cost2
        ? { cornerIndex: corner, horizontalIndex: i, verticalIndex: j, cost: cost1 }
        : { cornerIndex: corner, horizontalIndex: j, verticalIndex: i, cost: cost2 };
    if (!best || candidate.cost < best.cost) best = candidate;
  }

  const { cornerIndex, horizontalIndex, verticalIndex } = best;
  const corner = pts[cornerIndex];
  const changes = [];
  const aligned = pts.map((point, index) => {
    if (index === cornerIndex) return point;
    if (index === horizontalIndex) {
      if (point.py === corner.py) return point;
      changes.push({ index, axis: "y" });
      return { ...point, py: corner.py };
    }
    if (point.px === corner.px) return point;
    changes.push({ index, axis: "x" });
    return { ...point, px: corner.px };
  });
  return {
    points: aligned,
    changes,
    cornerIndex,
    horizontalIndex,
    verticalIndex,
    cost: best.cost,
  };
}

const emptyDoc = () => ({
  calibPoints: [],
  points: [],
  plotType: "linear",
});
// 根据当前文档的校准点重新计算所有数据点的数据坐标 x/y 与误差棒值 err；未校准时返回原像素点。
function recomputePoints(doc) {
  const t = fitCalibration(doc.calibPoints, doc.plotType);
  return t
    ? {
        model: t,
        points: doc.points.map((r) => ({
          ...r,
          ...applyCalibration(t, r.px, r.py),
          ...computeYError(t, r),
        })),
      }
    : {
        model: t,
        points: doc.points,
      };
}
function computeYError(model, point) {
  if (point.errPx == null || !Number.isFinite(point.errPx))
    return {
      err: undefined,
    };
  const r = applyCalibration(model, point.px, point.py - point.errPx),
    n = applyCalibration(model, point.px, point.py + point.errPx),
    i = Math.abs(r.y - n.y) / 2;
  return {
    err: Number.isFinite(i) ? i : undefined,
  };
}
function docFingerprint(doc) {
  return JSON.stringify([
    doc.plotType,
    doc.calibPoints.map((t) => [t.px, t.py, t.dx, t.dy]),
    doc.points.map((t) => [t.id, t.px, t.py, t.errPx ?? -1]),
  ]);
}
const sameDoc = (a, b) => docFingerprint(a) === docFingerprint(b),
  TAR_BLOCK_SIZE = 512,
  hl = new TextEncoder(),
  Og = new TextDecoder();
function writeTarOctal(e, t, r, n) {
  const i = Math.max(0, Math.floor(n))
    .toString(8)
    .padStart(r - 1, "0")
    .slice(-(r - 1));
  for (let a = 0; a < r - 1; a++) e[t + a] = i.charCodeAt(a);
  e[t + r - 1] = 0;
}
function readTarOctal(e, t, r) {
  let n = "";
  for (let a = 0; a < r; a++) {
    const s = e[t + a];
    if (s === 0 || s === 32) {
      if (n) break;
      continue;
    }
    n += String.fromCharCode(s);
  }
  const i = parseInt(n, 8);
  return Number.isFinite(i) ? i : 0;
}
function writeTarString(e, t, r, n) {
  const i = hl.encode(n);
  e.set(i.subarray(0, r), t);
}
function readTarString(e, t, r) {
  let n = t;
  for (; n < t + r && e[n] !== 0;) n++;
  return Og.decode(e.subarray(t, n));
}
function splitTarPath(e) {
  if (hl.encode(e).length <= 100)
    return {
      name: e,
      prefix: "",
    };
  for (let t = e.length - 1; t > 0; t--) {
    if (e[t] !== "/") continue;
    const r = e.slice(0, t),
      n = e.slice(t + 1);
    if (hl.encode(r).length <= 155 && hl.encode(n).length <= 100)
      return {
        name: n,
        prefix: r,
      };
  }
  return {
    name: e.slice(-90),
    prefix: "",
  };
}
function packTar(e) {
  const t = [],
    r = Math.floor(Date.now() / 1e3);
  for (const s of e) {
    const l = s.bytes,
      { name: o, prefix: u } = splitTarPath(s.name),
      f = new Uint8Array(TAR_BLOCK_SIZE);
    writeTarString(f, 0, 100, o);
    writeTarOctal(f, 100, 8, 420);
    writeTarOctal(f, 108, 8, 0);
    writeTarOctal(f, 116, 8, 0);
    writeTarOctal(f, 124, 12, l.length);
    writeTarOctal(f, 136, 12, r);
    f[156] = 48;
    writeTarString(f, 257, 6, "ustar");
    writeTarString(f, 263, 2, "00");
    writeTarString(f, 265, 32, "pd");
    writeTarString(f, 297, 32, "pd");
    writeTarString(f, 345, 155, u);
    for (let g = 148; g < 156; g++) f[g] = 32;
    let c = 0;
    for (let g = 0; g < TAR_BLOCK_SIZE; g++) c += f[g];
    const h = c.toString(8).padStart(6, "0").slice(-6);
    for (let g = 0; g < 6; g++) f[148 + g] = h.charCodeAt(g);
    f[154] = 0;
    f[155] = 32;
    t.push(f, l);
    const d = (TAR_BLOCK_SIZE - (l.length % TAR_BLOCK_SIZE)) % TAR_BLOCK_SIZE;
    if (d) {
      t.push(new Uint8Array(d));
    }
  }
  t.push(new Uint8Array(TAR_BLOCK_SIZE * 2));
  const n = t.reduce((s, l) => s + l.length, 0),
    i = new Uint8Array(n);
  let a = 0;
  for (const s of t) {
    i.set(s, a);
    a += s.length;
  }
  return i;
}
const isZeroTarBlock = (e, t) => {
  for (let r = 0; r < TAR_BLOCK_SIZE; r++) if (e[t + r] !== 0) return false;
  return true;
};
function unpackTar(e) {
  const t = [];
  let r = 0;
  for (; r + TAR_BLOCK_SIZE <= e.length && !isZeroTarBlock(e, r);) {
    const n = readTarString(e, r, 100),
      i = readTarString(e, r + 345, 155),
      a = readTarOctal(e, r + 124, 12),
      s = String.fromCharCode(e[r + 156] || 48),
      l = r + TAR_BLOCK_SIZE,
      o = l + a;
    if (o > e.length) break;
    if (s === "x" || s === "g" || s === "L") {
      r = l + Math.ceil(a / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;
      continue;
    }
    if (s === "0" || s === "\0") {
      t.push({
        name: i ? `${i}/${n}` : n,
        bytes: e.subarray(l, o),
      });
    }
    r = l + Math.ceil(a / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;
  }
  return t;
}
const PROJECT_APP_TAG = "plot-digitizer",
  PROJECT_FORMAT_VERSION = 3,
  PROJECT_EXT = "pdproj",
  PROJECT_JSON_FILE = "project.json",
  INFO_JSON_FILE = "info.json",
  PLOT_TYPES = ["linear", "semilog", "loglog"],
  isFiniteNum = (e) => typeof e == "number" && Number.isFinite(e),
  sanitizeFileName = (name, fallback = "project") =>
    name
      .replace(/[\\/]/g, "_")
      .replace(/[<>:"|?*\x00-\x1f]/g, "_")
      .trim() || fallback;
// 将工程打包为 .pdproj（ustar tar 格式，内含 info.json、project.json 和原图图片字节），返回 Uint8Array。
function serializeProject(e, t) {
  const { doc: r, image: n, view: i, settings: a } = e,
    s = sanitizeFileName(t),
    l = sanitizeFileName(n.name, "image.png"),
    o = {
      app: PROJECT_APP_TAG,
      version: PROJECT_FORMAT_VERSION,
      savedAt: new Date().toISOString(),
      image: {
        name: l,
        ...(n.path
          ? {
              path: n.path,
            }
          : {}),
      },
      plotType: r.plotType,
      calibPoints: r.calibPoints.map((c) => ({
        px: c.px,
        py: c.py,
        dx: c.dx,
        dy: c.dy,
      })),
      points: r.points.map((c) => ({
        id: c.id,
        px: c.px,
        py: c.py,
        ...(c.errPx != null
          ? {
              errPx: c.errPx,
            }
          : {}),
      })),
      view: i,
      settings: a,
    },
    u = {
      version: [PROJECT_FORMAT_VERSION, 0],
      json: PROJECT_JSON_FILE,
      images: [l],
    },
    f = [
      {
        name: `${s}/${INFO_JSON_FILE}`,
        bytes: new TextEncoder().encode(JSON.stringify(u)),
      },
      {
        name: `${s}/${PROJECT_JSON_FILE}`,
        bytes: new TextEncoder().encode(JSON.stringify(o)),
      },
      {
        name: `${s}/${l}`,
        bytes: n.bytes,
      },
    ];
  return packTar(f);
}
// 解析 .pdproj 工程文件字节：解 tar、校验版本（当前 v3）与字段合法性、去重数据点；成功返回 { ok: true, payload, warnings }，失败返回 { ok: false, error }。
function parseProjectFile(e) {
  let t;
  try {
    t = unpackTar(e);
  } catch {
    return {
      ok: false,
      error: "工程包解不开，文件可能已损坏",
    };
  }
  if (!t.length)
    return {
      ok: false,
      error: "工程包里没有任何文件",
    };
  const r =
    t.find((s) => s.name.endsWith(`/${PROJECT_JSON_FILE}`)) ??
    t.find((s) => s.name.endsWith(`/${INFO_JSON_FILE}`));
  if (!r || !r.name.endsWith(`/${PROJECT_JSON_FILE}`))
    return {
      ok: false,
      error: "工程包里找不到 project.json",
    };
  const n = t.find((s) => s.name.endsWith(`/${INFO_JSON_FILE}`));
  if (n)
    try {
      const s = JSON.parse(new TextDecoder().decode(n.bytes)),
        l = Array.isArray(s.version) ? Number(s.version[0]) : NaN;
      if (Number.isFinite(l) && l > PROJECT_FORMAT_VERSION)
        return {
          ok: false,
          error: `工程由更高版本（v${l}）保存，请升级软件后再打开`,
        };
    } catch {}
  const i = t.find((s) => s !== r && !s.name.endsWith(".json") && s.bytes.length > 0);
  if (!i)
    return {
      ok: false,
      error: "工程包里没有图片",
    };
  let a;
  try {
    a = JSON.parse(new TextDecoder().decode(r.bytes));
  } catch {
    return {
      ok: false,
      error: "工程数据不是合法 JSON，可能已损坏",
    };
  }
  return validateProjectData(a, i);
}
function validateProjectData(e, t) {
  if (!e || typeof e != "object")
    return {
      ok: false,
      error: "工程数据为空",
    };
  if (e.app !== PROJECT_APP_TAG)
    return {
      ok: false,
      error: "这不是 LyraPlot 的工程文件",
    };
  const r = isFiniteNum(e.version) ? e.version : 1;
  if (r > PROJECT_FORMAT_VERSION)
    return {
      ok: false,
      error: `工程数据来自更高版本（v${r}），请升级软件后再打开`,
    };
  const n = [],
    i = e.image ?? {},
    a = typeof i.path == "string" && i.path ? i.path : undefined,
    s = PLOT_TYPES.includes(e.plotType) ? e.plotType : "linear";
  if (e.plotType !== undefined && !PLOT_TYPES.includes(e.plotType)) {
    n.push("刻度类型无法识别，已按线性处理");
  }
  const l = Array.isArray(e.calibPoints) ? e.calibPoints : [],
    o = [];
  for (const v of l) {
    const S = v;
    if (
      S &&
      isFiniteNum(S.px) &&
      isFiniteNum(S.py) &&
      isFiniteNum(S.dx) &&
      isFiniteNum(S.dy)
    ) {
      o.push({
        px: S.px,
        py: S.py,
        dx: S.dx,
        dy: S.dy,
      });
    }
  }
  if (o.length !== l.length) {
    n.push(`忽略了 ${l.length - o.length} 个无效校准点`);
  }
  if (o.length > CALIB_POINT_COUNT) {
    n.push(`校准点超过 ${CALIB_POINT_COUNT} 个，已保留前 ${CALIB_POINT_COUNT} 个`);
    o.length = CALIB_POINT_COUNT;
  }
  const u = Array.isArray(e.points) ? e.points : [],
    f = [],
    c = new Set();
  let h = 0;
  for (const v of u) {
    const S = v;
    if (!S || !isFiniteNum(S.px) || !isFiniteNum(S.py)) {
      h++;
      continue;
    }
    let O = isFiniteNum(S.id) ? S.id : Date.now() + f.length;
    for (; c.has(O);) O += 1;
    c.add(O);
    const N = isFiniteNum(S.errPx) && S.errPx > 0 && S.errPx < 1e6 ? S.errPx : undefined;
    f.push({
      id: O,
      px: S.px,
      py: S.py,
      x: NaN,
      y: NaN,
      ...(N
        ? {
            errPx: N,
          }
        : {}),
    });
  }
  if (h) {
    n.push(`忽略了 ${h} 个无效数据点`);
  }
  const d = e.view,
    g =
      d && isFiniteNum(d.zoom) && isFiniteNum(d.tx) && isFiniteNum(d.ty) && d.zoom > 0
        ? {
            zoom: d.zoom,
            tx: d.tx,
            ty: d.ty,
          }
        : undefined,
    p = {},
    y = e.settings;
  if (y) {
    if (typeof y.crosshair == "boolean") {
      p.crosshair = y.crosshair;
    }
    if (typeof y.showMarkers == "boolean") {
      p.showMarkers = y.showMarkers;
    }
    if (typeof y.loupe == "boolean") {
      p.loupe = y.loupe;
    }
    for (const v of ["markerColor", "calibColor"])
      if (typeof y[v] == "string" && /^#[0-9a-fA-F]{3,8}$/.test(y[v])) {
        p[v] = y[v];
      }
  }
  const m =
      o.length || f.length
        ? {
            calibPoints: o,
            points: f,
            plotType: s,
          }
        : {
            ...emptyDoc(),
            plotType: s,
          },
    x = typeof i.name == "string" && i.name ? i.name : t.name.split("/").pop();
  return {
    ok: true,
    payload: {
      doc: m,
      image: {
        name: x,
        bytes: t.bytes,
        path: a,
      },
      view: g,
      settings: p,
    },
    warnings: n,
  };
}
export {
  CALIB_POINT_COUNT,
  serializeProject,
  formatInt,
  formatNumber,
  PROJECT_EXT,
  sameDoc,
  baseName,
  parseProjectFile,
  docFingerprint,
  currentStep,
  resetHistory,
  stripExtension,
  emptyDoc,
  undoHistory,
  createHistory,
  axisAngleDeg,
  orthogonalizeCalibPoints,
  canUndo,
  applyCalibration,
  canRedo,
  pushHistory,
  redoHistory,
  recomputePoints,
  sanitizeFileName,
  breakHistoryCoalescing,
  imageToScreen,
  screenToImage,
};

// 图片像素坐标 (px, py) 转画布显示坐标（CSS 像素）
function imageToScreen(px, py, view) {
  return { x: px * view.zoom + view.tx, y: py * view.zoom + view.ty };
}

// 画布显示坐标（CSS 像素）转图片像素坐标 (px, py)
function screenToImage(sx, sy, view) {
  return { px: (sx - view.tx) / view.zoom, py: (sy - view.ty) / view.zoom };
}
