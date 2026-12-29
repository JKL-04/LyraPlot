// 跨面板复用的基础 UI 小组件：数值输入框、状态栏项与分隔线、工具栏按钮与分隔线

import * as React from "react";
import { cx } from "../lib/cx.js";
import { useStore } from "../store/useStore.js";
import { Icon } from "./Icons.jsx";

// 数值输入框：输入过程中保留原始文本，失焦时格式化为指定有效位数并结束一次历史合并
export function NumberInput({
  value,
  onChange,
  placeholder,
  disabled = false,
  precision = 8,
  className,
}) {
  const formatValue = (input) =>
    Number.isFinite(input) ? String(Number(input.toPrecision(precision))) : "";
  const [text, setText] = React.useState(formatValue(value));

  React.useEffect(() => {
    setText(formatValue(value));
  }, [value, precision]);

  return (
    <input
      className={cx("field min-w-0 flex-1 text-right tabular-nums", className ?? "text-xs")}
      value={text}
      placeholder={placeholder}
      inputMode="decimal"
      disabled={disabled}
      onChange={(event) => {
        setText(event.target.value);
        const parsed = Number(event.target.value);
        if (event.target.value.trim() && Number.isFinite(parsed)) {
          onChange(parsed);
        }
      }}
      onBlur={() => {
        setText(formatValue(value));
        if (!disabled) useStore.getState().endEdit();
      }}
    />
  );
}

// 底部状态栏的标签 + 数值项
export function StatusItem({ label, value, wide }) {
  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      <span className="text-muted/80">{label}</span>
      <span className={cx("tabular-nums text-ink/80", wide && "max-w-[220px] truncate")}>
        {value}
      </span>
    </div>
  );
}

// 底部状态栏内的短竖分隔线
export function StatusDivider() {
  return <span className="h-3 w-px bg-line" />;
}

// 顶部工具栏图标按钮
export function ToolbarButton({ icon, label, onClick, disabled, active }) {
  return (
    <button
      type="button"
      className="icon-btn"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      data-active={active ? "true" : undefined}
    >
      <Icon name={icon} />
    </button>
  );
}

// 顶部工具栏分组分隔竖线
export function ToolbarSeparator() {
  return <span className="tb-sep" />;
}
