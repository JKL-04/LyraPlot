// 界面按钮图标：统一使用 Lucide 线性图标（24×24 网格、圆头描边，线宽统一 1.75）
// 通过 <Icon name="..." size={...} /> 使用，name 为项目内的语义化别名

import {
  ArrowUpDown,
  ChartSpline,
  CircleCheck,
  CircleHelp,
  Compass,
  Copy,
  Crosshair,
  Download,
  FileImage,
  FolderOpen,
  Hand,
  Image,
  Keyboard,
  MousePointerClick,
  Redo2,
  RotateCcw,
  Ruler,
  Save,
  Scan,
  ScanEye,
  Table,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { cx } from "../lib/cx.js";

const iconComponents = {
  open: FileImage,
  project: FolderOpen,
  save: Save,
  undo: Undo2,
  redo: Redo2,
  "zoom-in": ZoomIn,
  "zoom-out": ZoomOut,
  fit: Scan,
  pan: Hand,
  calibrate: Ruler,
  pick: MousePointerClick,
  error: ArrowUpDown,
  table: Table,
  export: Download,
  help: CircleHelp,
  close: X,
  delete: Trash2,
  image: Image,
  copy: Copy,
  align: Crosshair,
  reset: RotateCcw,
  loupe: ScanEye,
  start: Compass,
  plottypes: ChartSpline,
  shortcuts: Keyboard,
  check: CircleCheck,
};

export function Icon({ name, size = 18, className }) {
  const IconComponent = iconComponents[name];
  if (!IconComponent) return null;
  return (
    <IconComponent
      size={size}
      strokeWidth={1.75}
      className={cx("shrink-0", className)}
      aria-hidden="true"
    />
  );
}
