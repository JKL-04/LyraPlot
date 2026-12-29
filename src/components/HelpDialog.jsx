// 使用帮助弹窗：快速上手 / 三点校准 / 取点与导出 / 坐标类型 / 快捷键 五个分区，配大图示意与可读正文

import * as React from "react";
import { cx } from "../lib/cx.js";
import { PLOT_TYPE_OPTIONS } from "../lib/plotGuide.js";
import {
  FIXED_SHORTCUTS,
  SHORTCUT_ACTIONS,
  findShortcutConflict,
  isDefaultShortcuts,
  shortcutFromEvent,
  shortcutLabel,
} from "../lib/shortcuts.js";
import { restoreDefaultShortcuts, updateShortcut } from "../session/actions.js";
import { useStore } from "../store/useStore.js";
import { Icon } from "./Icons.jsx";

const SECTIONS = [
  { id: "start", label: "快速上手", icon: "start" },
  { id: "calib", label: "三点校准", icon: "calibrate" },
  { id: "pick", label: "取点与导出", icon: "pick" },
  { id: "plot-types", label: "坐标类型", icon: "plottypes" },
  { id: "shortcuts", label: "快捷键", icon: "shortcuts" },
];

const ACTION_GROUPS = ["文件", "编辑", "视图", "工具"].map((title) => ({
  title,
  actions: SHORTCUT_ACTIONS.filter((action) => action.group === title),
}));

const QUICK_STEPS = [
  {
    art: "open",
    title: "打开图片",
    text: (k) => `点工具栏「打开图片」（${k("openImage")}），或把图片拖进窗口，按 Ctrl+V 粘贴截图。`,
  },
  {
    art: "calib",
    title: "三点校准",
    text: (k) => `点工具栏「校准」或按 ${k("toggleCalib")}，在图上点 3 个已知坐标点，在右侧填「实际 X / 实际 Y」，再点「一键拉直」。`,
  },
  {
    art: "pick",
    title: "切回取点",
    text: (k) => `按 ${k("toolPick")} 或点工具栏「取点」，在图上点击采样；按 ${k("toolError")} 给数据点标误差棒。`,
  },
  {
    art: "export",
    title: "导出与保存",
    text: (k) => `右侧底部导出 CSV / Excel；${k("saveProject")} 保存工程（.pdproj），下次接着改。`,
  },
];

const CALIB_GUIDE = [
  {
    title: "选 3 个点",
    text: (k) => `点工具栏「校准」或按 ${k("toggleCalib")} 进入校准模式，在图上分别点：直角顶点（如原点）、X 轴上的点、Y 轴上的点。放满 3 个自动停止，尽量选相距远、刻度清晰的位置。`,
  },
  {
    title: "填实际坐标",
    text: () => "在右侧校准表填每个点的「实际 X / 实际 Y」——就是图上刻度对应的数值。像素坐标会自动记下，也可以手动改。对数轴的实际值必须大于 0。",
  },
  {
    title: "一键拉直",
    text: () => "手点难免有偏差。点「一键拉直」会自动把最像直角的那点当直角点，另两点贴齐它的水平线和垂直线；按钮变成绿色「已拉直」就完成了。",
  },
  {
    title: "检查与微调",
    text: (k) => `右侧底部看校准状态：残差越小越准，X 轴倾角接近 0° 说明图没拍歪。可按 ${k("undo")} 撤销，或点校准表上方「清空」重新放点。`,
  },
];

const PICK_GUIDE = [
  {
    icon: "pick",
    title: "取点",
    text: (k) => `按 ${k("toolPick")} 或点工具栏「取点」，在图上点击要采样的位置；右侧数据点表立即新增一行，按校准自动换算成 X / Y。`,
  },
  {
    icon: "table",
    title: "框选与删除",
    text: (k) => `取点模式下左键拖拽可框选（按住 Shift 累加），按 ${k("deleteSelected")} 删除；也可在右侧表格选中一行后删掉。`,
  },
  {
    icon: "error",
    title: "标误差棒",
    text: (k) => `按 ${k("toolError")} 或点工具栏「误差棒」，先点一个已有数据点，再点误差棒的上端、下端；标好后数据表会显示 ±SE / ±SD 数值。`,
  },
  {
    icon: "loupe",
    title: "放大与放大镜",
    text: (k) => `滚轮以光标为中心缩放；按 ${k("toolPan")} 或按住空格拖动平移；按 ${k("toggleLoupe")} 或点工具栏放大镜开启「像素放大镜」，看光标处的精确像素和数值。`,
  },
  {
    icon: "export",
    title: "导出数据",
    text: () => "在右侧数据表底部点「导出 CSV」或「导出 Excel」；点表头「±SE」可切换显示 SE（标准误）/ SD（标准差）。",
  },
  {
    icon: "save",
    title: "保存与打开工程",
    text: (k) => `${k("saveProject")} 保存工程（.pdproj），下次按 ${k("openProject")} 打开继续；${k("openImage")} 打开新图片，${k("exportCsv")} 快速导出 CSV。`,
  },
];

const TYPE_BADGE = {
  linear: "bg-accent-soft text-accent",
  semilog: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  loglog: "bg-violet-50 text-violet-700 ring-1 ring-violet-200",
};

function SectionHeading({ title, desc }) {
  return (
    <div>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      <p className="mt-1.5 text-[13px] leading-5 text-muted">{desc}</p>
    </div>
  );
}

// 步骤插图里的小号校准点（快速上手用）
function MiniCalibDot({ x, y, n }) {
  return (
    <g>
      <circle cx={x} cy={y} r="10" fill="#f97316" fillOpacity="0.14" />
      <circle cx={x} cy={y} r="5.8" fill="#ffffff" stroke="#f97316" strokeWidth="1.9" />
      <circle cx={x} cy={y} r="1.9" fill="#f97316" />
      <circle cx={x + 8} cy={y - 8} r="7.6" fill="#ffffff" />
      <circle cx={x + 8} cy={y - 8} r="6.3" fill="#f97316" />
      <text
        x={x + 8}
        y={y - 8}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="9"
        fontWeight="700"
        fill="#ffffff"
      >
        {n}
      </text>
    </g>
  );
}

// 三点校准大图里的校准点
function BigCalibDot({ x, y, n }) {
  return (
    <g>
      <circle cx={x} cy={y} r="14" fill="#f97316" fillOpacity="0.14" />
      <circle cx={x} cy={y} r="8" fill="#ffffff" stroke="#f97316" strokeWidth="2.3" />
      <circle cx={x} cy={y} r="2.6" fill="#f97316" />
      <circle cx={x + 12} cy={y - 12} r="11.5" fill="#ffffff" />
      <circle cx={x + 12} cy={y - 12} r="9.8" fill="#f97316" />
      <text
        x={x + 12}
        y={y - 12}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="12"
        fontWeight="700"
        fill="#ffffff"
      >
        {n}
      </text>
    </g>
  );
}

function QuickArt({ kind }) {
  if (kind === "open") {
    return (
      <svg viewBox="0 0 300 96" className="h-auto w-full" role="img" aria-label="打开图片">
        <rect x="84" y="8" width="132" height="80" rx="10" fill="#ffffff" stroke="#dbe3ee" strokeWidth="1.5" />
        <rect x="96" y="20" width="108" height="46" rx="6" fill="#eff6ff" />
        <circle cx="114" cy="34" r="6" fill="#fbbf24" />
        <path d="M98 62 L122 42 L140 56 L158 44 L202 64 Z" fill="#93c5fd" />
        <rect x="96" y="73" width="54" height="5" rx="2.5" fill="#e5e7eb" />
        <rect x="156" y="73" width="48" height="5" rx="2.5" fill="#eef1f6" />
        <rect x="26" y="32" width="46" height="32" rx="9" fill="#2563eb" />
        <path d="M43 48 h12 M49 42 v12" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M76 48 H84" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" strokeDasharray="3 4" />
        <rect x="220" y="20" width="58" height="24" rx="12" fill="#ffffff" stroke="#dbe3ee" strokeWidth="1.3" />
        <text x="249" y="36" textAnchor="middle" fontSize="11.5" fill="#475569">
          拖入
        </text>
        <rect x="220" y="52" width="58" height="24" rx="12" fill="#ffffff" stroke="#dbe3ee" strokeWidth="1.3" />
        <text x="249" y="68" textAnchor="middle" fontSize="11.5" fill="#475569">
          Ctrl+V
        </text>
        <path d="M216 32 H220 M216 48 H220 M216 64 H220" stroke="#cbd5e1" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "calib") {
    return (
      <svg viewBox="0 0 300 96" className="h-auto w-full" role="img" aria-label="三点校准">
        <path
          d="M44 44 H264 M44 64 H264 M94 84 V10 M144 84 V10 M194 84 V10 M244 84 V10"
          stroke="#eef1f6"
          strokeWidth="1"
        />
        <path d="M44 84 H264 M44 84 V10" fill="none" stroke="#cbd5e1" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M60 78 H234 M60 78 V22" fill="none" stroke="#f97316" strokeOpacity="0.35" strokeWidth="1.4" strokeDasharray="4 4" />
        <MiniCalibDot x={60} y={78} n="1" />
        <MiniCalibDot x={234} y={78} n="2" />
        <MiniCalibDot x={60} y={22} n="3" />
      </svg>
    );
  }
  if (kind === "pick") {
    const points = [
      [58, 74],
      [96, 66],
      [134, 60],
      [172, 48],
      [210, 40],
      [246, 28],
    ];
    return (
      <svg viewBox="0 0 300 96" className="h-auto w-full" role="img" aria-label="取点与误差棒">
        <path
          d="M34 60 H268 M34 36 H268 M84 84 V10 M134 84 V10 M184 84 V10 M234 84 V10"
          stroke="#eef1f6"
          strokeWidth="1"
        />
        <path d="M34 84 H268 M34 84 V10" fill="none" stroke="#cbd5e1" strokeWidth="1.6" strokeLinecap="round" />
        <path
          d="M58 74 L96 66 L134 60 L172 48 L210 40 L246 28"
          fill="none"
          stroke="#2563eb"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="172" cy="48" r="9" fill="#2563eb" fillOpacity="0.16" />
        <line x1="172" y1="34" x2="172" y2="62" stroke="#2563eb" strokeWidth="1.6" />
        <line x1="166" y1="34" x2="178" y2="34" stroke="#2563eb" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="166" y1="62" x2="178" y2="62" stroke="#2563eb" strokeWidth="1.6" strokeLinecap="round" />
        {points.map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="4.6" fill="#2563eb" stroke="#ffffff" strokeWidth="1.8" />
        ))}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 300 96" className="h-auto w-full" role="img" aria-label="导出数据">
      <rect x="42" y="8" width="124" height="80" rx="10" fill="#ffffff" stroke="#dbe3ee" strokeWidth="1.4" />
      <path d="M42 18 a10 10 0 0 1 10 -10 H156 a10 10 0 0 1 10 10 V28 H42 Z" fill="#f5f7fb" />
      <line x1="42" y1="28" x2="166" y2="28" stroke="#e5e7eb" />
      <rect x="56" y="38" width="38" height="5" rx="2.5" fill="#cbd5e1" />
      <rect x="56" y="48" width="52" height="5" rx="2.5" fill="#e5e7eb" />
      <rect x="56" y="58" width="44" height="5" rx="2.5" fill="#e5e7eb" />
      <rect x="56" y="68" width="56" height="5" rx="2.5" fill="#e5e7eb" />
      <rect x="184" y="18" width="80" height="28" rx="9" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.3" />
      <path d="M198 26 v8 M194.5 30.5 L198 34 L201.5 30.5 M193.5 39 h9" fill="none" stroke="#2563eb" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <text x="209" y="36" fontSize="11.5" fill="#374151">
        CSV
      </text>
      <rect x="184" y="52" width="80" height="28" rx="9" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.3" />
      <path d="M198 60 v8 M194.5 64.5 L198 68 L201.5 64.5 M193.5 73 h9" fill="none" stroke="#2563eb" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <text x="209" y="70" fontSize="11.5" fill="#374151">
        Excel
      </text>
    </svg>
  );
}

function StartSection() {
  const shortcuts = useStore((s) => s.shortcuts);
  const k = (id) => shortcutLabel(shortcuts[id], false);
  return (
    <div className="space-y-4">
      <SectionHeading
        title="四步把图表图片变成数据"
        desc="顺序就是「先校准 → 再取点 → 最后导出」。右侧工作台会一直同时显示校准表和数据表。"
      />
      <div className="grid grid-cols-2 gap-3">
        {QUICK_STEPS.map((step, index) => (
          <div key={step.title} className="overflow-hidden rounded-2xl border border-line bg-panel">
            <div className="border-b border-line/70 bg-[#fbfcfe] px-3 py-2">
              <QuickArt kind={step.art} />
            </div>
            <div className="p-3.5">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-white">
                  {index + 1}
                </span>
                <span className="text-[13.5px] font-semibold text-ink">{step.title}</span>
              </div>
              <p className="mt-2 text-[12.5px] leading-5 text-muted">{step.text(k)}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// 校准大图：左边手点偏差，右边一键拉直后自动成直角
function CalibDiagram() {
  return (
    <svg viewBox="0 0 680 250" className="h-auto w-full" role="img" aria-label="一键拉直前后对比示意">
      <defs>
        <pattern id="help-calib-dots" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.8" fill="#e2e8f0" />
        </pattern>
      </defs>
      <rect x="0.5" y="0.5" width="679" height="249" rx="14" fill="#fbfcfe" />
      <rect x="0.5" y="0.5" width="679" height="249" rx="14" fill="url(#help-calib-dots)" />
      <rect x="0.5" y="0.5" width="679" height="249" rx="14" fill="none" stroke="#e5e7eb" />

      <text x="34" y="34" fontSize="15" fontWeight="600" fill="#111827">
        拉直前：手点有偏差
      </text>
      <text x="34" y="54" fontSize="12" fill="#6b7280">
        三个点还没有完全成直角
      </text>
      <path d="M80 186 H296 M80 186 V86" fill="none" stroke="#cbd5e1" strokeWidth="1.3" strokeDasharray="4 4" />
      <path
        d="M80 186 L286 194 M80 186 L90 92"
        fill="none"
        stroke="#f97316"
        strokeOpacity="0.45"
        strokeWidth="1.6"
        strokeDasharray="5 4"
      />
      <BigCalibDot x={80} y={186} n="1" />
      <BigCalibDot x={286} y={194} n="2" />
      <BigCalibDot x={90} y={92} n="3" />
      <text x="242" y="228" textAnchor="middle" fontSize="12" fill="#b45309">
        点 2 偏下
      </text>
      <text x="128" y="98" fontSize="12" fill="#b45309">
        点 3 偏右
      </text>

      <rect x="326" y="108" width="88" height="36" rx="18" fill="#2563eb" />
      <text x="370" y="131" textAnchor="middle" fontSize="13" fontWeight="600" fill="#ffffff">
        一键拉直
      </text>

      <text x="444" y="34" fontSize="15" fontWeight="600" fill="#111827">
        拉直后：自动成直角
      </text>
      <text x="444" y="54" fontSize="12" fill="#6b7280">
        点 1 自动认作直角点
      </text>
      <text x="444" y="73" fontSize="12" fill="#6b7280">
        点 2 贴齐水平 · 点 3 贴齐垂直
      </text>
      <path d="M470 188 H628" fill="none" stroke="#f97316" strokeOpacity="0.55" strokeWidth="1.6" strokeDasharray="5 4" />
      <path d="M470 188 V100" fill="none" stroke="#2563eb" strokeOpacity="0.45" strokeWidth="1.6" strokeDasharray="5 4" />
      <path d="M486 188 V174 H470" fill="none" stroke="#2563eb" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <BigCalibDot x={470} y={188} n="1" />
      <BigCalibDot x={612} y={188} n="2" />
      <BigCalibDot x={470} y={112} n="3" />
    </svg>
  );
}

function CalibSection() {
  const shortcuts = useStore((s) => s.shortcuts);
  const k = (id) => shortcutLabel(shortcuts[id], false);
  return (
    <div className="space-y-4">
      <SectionHeading
        title="三点校准"
        desc="用图上 3 个已知坐标点，建立像素和真实数值的换算关系；手点有偏差时，用「一键拉直」修正。"
      />
      <CalibDiagram />
      <div className="grid grid-cols-2 gap-3">
        {CALIB_GUIDE.map((item, index) => (
          <div key={item.title} className="rounded-2xl border border-line bg-panel p-3.5">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-orange-50 text-xs font-bold tabular-nums text-orange-600 ring-1 ring-orange-200">
                {index + 1}
              </span>
              <span className="text-[13.5px] font-semibold text-ink">{item.title}</span>
            </div>
            <p className="mt-2 text-[12.5px] leading-5 text-muted">{item.text(k)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function PickSection() {
  const shortcuts = useStore((s) => s.shortcuts);
  const k = (id) => shortcutLabel(shortcuts[id], false);
  return (
    <div className="space-y-4">
      <SectionHeading
        title="取点与导出"
        desc="校准完成后切回取点模式，点哪里就记哪里；右侧数据表实时同步。"
      />
      <div className="grid grid-cols-2 gap-3">
        {PICK_GUIDE.map((item) => (
          <div key={item.title} className="rounded-2xl border border-line bg-panel p-3.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                <Icon name={item.icon} size={15} />
              </span>
              <span className="text-[13.5px] font-semibold text-ink">{item.title}</span>
            </div>
            <p className="mt-2 text-[12.5px] leading-5 text-muted">{item.text(k)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

const LOG_MINOR = [2, 3, 4, 5, 6, 7, 8, 9].map((value) => Math.log10(value));

// 坐标类型大图：线性等距刻度；半对数 / 双对数展示对数刻度（越靠近下一个数量级越密）
function PlotTypeDiagram({ type }) {
  const x0 = 34;
  const x1 = 224;
  const yBottom = 104;
  const yTop = 18;
  const linearX = [34, 81.5, 129, 176.5, 224];
  const linearXLabels = ["0", "2", "4", "6", "8"];
  const linearY = [104, 76.7, 49.3, 22];
  const linearYLabels = ["0", "4", "8", "12"];
  const logYMajor = [104, 63, 22];
  const logLabelsY = ["1", "10", "100"];
  const logXMajor = [34, 129, 224];
  const logLabelsX = ["1", "10", "100"];
  const axis = `M${x0} ${yTop} V${yBottom} H${x1}`;
  return (
    <svg viewBox="0 0 240 140" className="h-auto w-full" role="img" aria-label={`${type} 刻度示意`}>
      <path d={axis} fill="none" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
      {(type === "linear" || type === "semilog") &&
        linearX.map((x, index) => (
          <g key={`x-${x}`}>
            <line x1={x} y1={yBottom} x2={x} y2={yBottom + 5} stroke="#64748b" strokeWidth="1.4" />
            <text x={x} y={yBottom + 21} textAnchor="middle" fontSize="11.5" fill="#64748b">
              {linearXLabels[index]}
            </text>
          </g>
        ))}
      {type === "loglog" &&
        logXMajor.map((x, index) => (
          <g key={`lx-${x}`}>
            <line x1={x} y1={yBottom} x2={x} y2={yBottom + 5} stroke="#64748b" strokeWidth="1.4" />
            <text x={x} y={yBottom + 21} textAnchor="middle" fontSize="11.5" fill="#64748b">
              {logLabelsX[index]}
            </text>
            {index < logXMajor.length - 1 &&
              LOG_MINOR.map((log) => {
                const minorX = x + (logXMajor[index + 1] - x) * log;
                return (
                  <line
                    key={`${x}-${log}`}
                    x1={minorX}
                    y1={yBottom}
                    x2={minorX}
                    y2={yBottom + 3}
                    stroke="#94a3b8"
                    strokeWidth="1"
                  />
                );
              })}
          </g>
        ))}
      {type === "linear" &&
        linearY.map((y, index) => (
          <g key={`y-${y}`}>
            <line x1={x0} y1={y} x2={x0 - 5} y2={y} stroke="#64748b" strokeWidth="1.4" />
            <text
              x={x0 - 9}
              y={y}
              textAnchor="end"
              dominantBaseline="central"
              fontSize="11.5"
              fill="#64748b"
            >
              {linearYLabels[index]}
            </text>
          </g>
        ))}
      {(type === "semilog" || type === "loglog") && (
        <>
          {[
            [yBottom, 63],
            [63, 22],
          ].map(([base, top]) =>
            LOG_MINOR.map((log) => {
              const y = base - (base - top) * log;
              return (
                <line
                  key={`${base}-${log}`}
                  x1={x0}
                  y1={y}
                  x2={x0 - 3}
                  y2={y}
                  stroke="#94a3b8"
                  strokeWidth="1"
                />
              );
            }),
          )}
          {logYMajor.map((y, index) => (
            <g key={`ly-${y}`}>
              <line x1={x0} y1={y} x2={x0 - 5} y2={y} stroke="#64748b" strokeWidth="1.4" />
              <text
                x={x0 - 9}
                y={y}
                textAnchor="end"
                dominantBaseline="central"
                fontSize="11.5"
                fill="#64748b"
              >
                {logLabelsY[index]}
              </text>
            </g>
          ))}
        </>
      )}
    </svg>
  );
}

function PlotTypesSection() {
  return (
    <div className="space-y-3.5">
      <SectionHeading
        title="三种坐标类型"
        desc="按图表刻度规律选：选错了算出来的数据会整体偏掉。不确定就对照下面的刻度图。"
      />
      {PLOT_TYPE_OPTIONS.map((item) => (
        <div
          key={item.id}
          className="flex items-center gap-4 rounded-2xl border border-line bg-panel p-4"
        >
          <div className="flex w-[240px] shrink-0 items-center justify-center rounded-xl border border-line bg-[#fbfcfe] p-2">
            <PlotTypeDiagram type={item.id} />
          </div>
          <div className="min-w-0 flex-1">
            <span
              className={cx(
                "inline-block rounded-md px-2 py-0.5 text-xs font-semibold leading-none",
                TYPE_BADGE[item.id],
              )}
            >
              {item.label}
            </span>
            <div className="mt-2 space-y-1.5 text-[12.5px] leading-5 text-muted">
              <p>
                <span className="font-semibold text-ink">是什么：</span>
                {item.hint.what}
              </p>
              <p>
                <span className="font-semibold text-ink">怎么认：</span>
                {item.hint.how}
              </p>
              <p>
                <span className="font-semibold text-ink">什么时候用：</span>
                {item.hint.when}
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Kbd({ children, className }) {
  return (
    <kbd
      className={cx(
        "inline-block shrink-0 rounded-md border border-line bg-black/[0.03] px-2.5 py-1 text-center text-xs text-ink",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

function ShortcutsSection() {
  const shortcuts = useStore((s) => s.shortcuts);
  const [recording, setRecording] = React.useState(null);
  const [feedback, setFeedback] = React.useState(null);
  const feedbackTimer = React.useRef(null);

  React.useEffect(
    () => () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    },
    [],
  );

  const showFeedback = (kind, text, autoClear = true) => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    setFeedback({ kind, text });
    if (autoClear) {
      feedbackTimer.current = setTimeout(() => setFeedback(null), 2600);
    }
  };

  React.useEffect(() => {
    if (!recording) return undefined;
    const onKeyDown = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape" && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        setRecording(null);
        showFeedback("info", "已取消修改");
        return;
      }
      const captured = shortcutFromEvent(event);
      if (!captured) return; // 只按了修饰键，继续等待
      const conflict = findShortcutConflict(shortcuts, recording, captured);
      if (conflict) {
        showFeedback("error", conflict.message, false);
        return;
      }
      const result = updateShortcut(recording, captured);
      if (result) {
        showFeedback("error", result.message, false);
        return;
      }
      setRecording(null);
      showFeedback("ok", `已改为「${shortcutLabel(captured, true)}」，自动保存`);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recording, shortcuts]);

  const startRecording = (action) => {
    if (recording === action.id) {
      setRecording(null);
      setFeedback(null);
      return;
    }
    setRecording(action.id);
    showFeedback("info", `请按下「${action.label}」的新按键，按 Esc 取消`, false);
  };

  const handleReset = () => {
    setRecording(null);
    restoreDefaultShortcuts();
    showFeedback("ok", "已恢复默认快捷键，自动保存");
  };

  const isDefault = isDefaultShortcuts(shortcuts);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <SectionHeading
          title="快捷键"
          desc="点击按键框即可修改：按下新的按键组合，按 Esc 取消；修改会自动保存。输入框打字时快捷键不会触发。"
        />
        <button
          type="button"
          onClick={handleReset}
          disabled={isDefault}
          title={isDefault ? "当前已经是默认快捷键" : "把所有快捷键恢复为默认值"}
          className="mt-0.5 flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-panel px-3 text-xs text-ink transition-colors hover:border-line-strong hover:bg-black/[0.03] disabled:cursor-default disabled:opacity-45"
        >
          <Icon name="reset" size={14} />
          恢复默认
        </button>
      </div>
      {feedback && (
        <div
          className={cx(
            "flex items-center gap-2 rounded-xl border px-3 py-2 text-xs leading-5",
            feedback.kind === "error"
              ? "border-danger/25 bg-danger/5 text-danger"
              : feedback.kind === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-accent/20 bg-accent-soft/40 text-accent",
          )}
        >
          <Icon
            name={
              feedback.kind === "error"
                ? "close"
                : feedback.kind === "ok"
                  ? "check"
                  : "shortcuts"
            }
            size={14}
          />
          <span>{feedback.text}</span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        {ACTION_GROUPS.map((group) => (
          <div key={group.title} className="rounded-2xl border border-line bg-panel p-3.5">
            <div className="mb-2.5 text-xs font-semibold text-muted">{group.title}</div>
            <div className="space-y-2">
              {group.actions.map((action) => {
                const active = recording === action.id;
                return (
                  <div key={action.id} className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => startRecording(action)}
                      title={active ? "按下新按键，Esc 取消" : "点击修改这个快捷键"}
                      className={cx(
                        "inline-flex h-[30px] min-w-[118px] shrink-0 items-center justify-center rounded-md border px-2.5 text-center text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/30",
                        active
                          ? "border-accent bg-accent-soft font-semibold text-accent ring-2 ring-accent/20"
                          : "border-line bg-black/[0.03] text-ink hover:border-accent/40 hover:bg-accent-soft/40 hover:text-accent",
                      )}
                    >
                      {active ? "请按键…" : shortcutLabel(shortcuts[action.id], true)}
                    </button>
                    <span className="text-[12.5px] leading-5 text-muted">{action.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-line bg-black/[0.02] p-3.5">
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-muted">
          <Icon name="shortcuts" size={14} />
          固定操作（不参与修改）
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {FIXED_SHORTCUTS.map((item) => (
            <div key={`${item.keys}-${item.label}`} className="flex items-center gap-2">
              <Kbd className="min-w-[76px]">{item.keys}</Kbd>
              <span className="text-[12px] leading-5 text-muted">{item.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function HelpDialog() {
  const open = useStore((s) => s.helpOpen);
  const helpSection = useStore((s) => s.helpSection);
  const setHelpOpen = useStore((s) => s.setHelpOpen);
  const setHelpSection = useStore((s) => s.setHelpSection);
  const scrollRef = React.useRef(null);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setHelpOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setHelpOpen]);

  React.useEffect(() => {
    if (open && scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [open, helpSection]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/25 p-6 backdrop-blur-[2px]"
      onClick={() => setHelpOpen(false)}
    >
      <div
        className="flex h-[660px] max-h-[90vh] w-[900px] max-w-[96vw] flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_20px_60px_rgba(17,24,39,0.25)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
            <Icon name="help" size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">使用帮助</h2>
            <p className="text-xs text-muted">LyraPlot 使用说明与快捷键</p>
          </div>
          <button
            type="button"
            className="icon-btn ml-auto h-8 w-8"
            title="关闭 (Esc)"
            aria-label="关闭帮助"
            onClick={() => setHelpOpen(false)}
          >
            <Icon name="close" size={17} />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav className="flex w-[176px] shrink-0 flex-col gap-1 border-r border-line bg-black/[0.02] p-3">
            {SECTIONS.map((item) => {
              const active = helpSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setHelpSection(item.id)}
                  className={cx(
                    "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13px] transition-colors",
                    active
                      ? "bg-panel font-semibold text-accent shadow-sm ring-1 ring-line"
                      : "text-muted hover:bg-black/[0.035] hover:text-ink",
                  )}
                >
                  <Icon name={item.icon} size={16} />
                  {item.label}
                </button>
              );
            })}
          </nav>
          <div ref={scrollRef} className="min-w-0 flex-1 select-text overflow-auto p-6">
            {helpSection === "start" && <StartSection />}
            {helpSection === "calib" && <CalibSection />}
            {helpSection === "pick" && <PickSection />}
            {helpSection === "plot-types" && <PlotTypesSection />}
            {helpSection === "shortcuts" && <ShortcutsSection />}
          </div>
        </div>
      </div>
    </div>
  );
}
