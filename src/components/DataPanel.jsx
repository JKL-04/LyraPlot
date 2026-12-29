// 数据点面板（E 方案下半区）：常驻数据表 + 复制/删除 + 校准状态 + 等大的 CSV / Excel 导出按钮

import * as React from "react";
import { useShallow } from "zustand/react/shallow";
import { buildCsvText } from "../export/csv.js";
import { exportCsv, exportExcel } from "../export/exporters.js";
import { cx } from "../lib/cx.js";
import { shortcutLabel } from "../lib/shortcuts.js";
import {
  CALIB_POINT_COUNT,
  axisAngleDeg,
  formatInt,
  formatNumber,
  stripExtension,
} from "../model.js";
import {
  useCalibPoints,
  usePlotType,
  usePoints,
  useStore,
} from "../store/useStore.js";
import { Icon } from "./Icons.jsx";

export function DataPanel() {
  const points = usePoints();
  const calibPoints = useCalibPoints();
  const plotType = usePlotType();
  const model = useStore((s) => s.model);
  const selected = useStore((s) => s.selected);
  const fileName = useStore((s) => s.fileName);
  const errKind = useStore((s) => s.settings.errKind);
  const deleteShortcut = useStore((s) => s.shortcuts.deleteSelected);
  const { select, removePoints, clearPoints, notify, setErrKind } = useStore(
    useShallow((s) => ({
      select: s.select,
      removePoints: s.removePoints,
      clearPoints: s.clearPoints,
      notify: s.notify,
      setErrKind: s.setErrKind,
    })),
  );

  const errLabel = errKind === "sd" ? "SD" : "SE";
  const [exporting, setExporting] = React.useState(false);
  const selectedSet = React.useMemo(() => new Set(selected), [selected]);
  const baseName = stripExtension(fileName || "data");

  const placedCount = Math.min(calibPoints.length, CALIB_POINT_COUNT);
  const axisAngle = model ? axisAngleDeg(model) : null;
  const hasInvalidLogValue =
    !model &&
    placedCount >= CALIB_POINT_COUNT &&
    plotType !== "linear" &&
    calibPoints.some((pt) =>
      plotType === "semilog" ? pt.dy <= 0 : pt.dx <= 0 || pt.dy <= 0,
    );
  const statusLabel = model ? "已校准" : "未校准";
  const statusDetail = model
    ? `残差 ${formatNumber(model.rms, 3)} · X 轴 ${axisAngle.toFixed(2)}°`
    : hasInvalidLogValue
      ? "对数轴需填正数（不能为 0）"
      : placedCount < CALIB_POINT_COUNT
        ? `已放置 ${placedCount}/${CALIB_POINT_COUNT} 个点`
        : "等待填写坐标";
  const statusDotClass = model
    ? "bg-emerald-500"
    : placedCount > 0
      ? "bg-amber-400"
      : "bg-gray-300";
  const statusLabelClass = model
    ? "text-emerald-700"
    : placedCount > 0
      ? "text-amber-600"
      : "text-muted";

  const handleExport = async (format) => {
    if (!points.length || exporting) return;
    setExporting(true);
    try {
      const saved =
        format === "csv"
          ? await exportCsv(points, baseName)
          : await exportExcel(points, baseName);
      if (saved) notify(`已导出 ${points.length} 个点`);
    } catch {
      notify("导出失败，目标文件可能正被占用", "error");
    } finally {
      setExporting(false);
    }
  };

  const handleCopy = async () => {
    if (points.length) {
      await navigator.clipboard.writeText(buildCsvText(points));
      notify(`已复制 ${points.length} 行到剪贴板`);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col px-3.5 pb-3 pt-2.5">
      <div className="mb-2 flex h-7 shrink-0 items-center gap-1.5 px-1">
        <Icon name="table" size={14} className="text-accent" />
        <span className="text-xs font-semibold text-ink">数据点</span>
        <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums text-accent">
          {points.length}
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          <button
            className="icon-btn h-7 w-7"
            title="复制为 CSV 文本"
            onClick={handleCopy}
            disabled={!points.length}
          >
            <Icon name="copy" size={14} />
          </button>
          <button
            className="icon-btn h-7 w-7"
            title="清空全部数据点"
            onClick={clearPoints}
            disabled={!points.length}
          >
            <Icon name="delete" size={14} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-[10px] border border-line bg-panel">
        <table className="point-table w-full table-fixed border-collapse text-[11px]">
          <colgroup>
            <col className="w-[30px]" />
            <col className="w-[62px]" />
            <col className="w-[62px]" />
            <col className="w-[58px]" />
            <col />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-[#f8fafc]">
            <tr className="text-[10px] text-muted">
              <th className="h-7 border-b border-line pl-3 pr-2 text-left font-medium">#</th>
              <th className="h-7 border-b border-line px-2 text-right font-medium">X</th>
              <th className="h-7 border-b border-line px-2 text-right font-medium">Y</th>
              <th className="h-7 border-b border-line px-2 text-right font-medium">
                <button
                  className="text-muted transition-colors hover:text-accent"
                  title="点击切换误差列语义：SE（标准误）/ SD（标准差）"
                  onClick={() => setErrKind(errKind === "se" ? "sd" : "se")}
                >
                  ±{errLabel}
                </button>
              </th>
              <th className="h-7 border-b border-line pl-2 pr-3 text-right font-medium">像素</th>
            </tr>
          </thead>
          <tbody>
            {points.length === 0 ? (
              <tr>
                <td colSpan={5} className="h-[240px] border-0 p-0 text-center align-middle">
                  <div className="flex flex-col items-center justify-center gap-1.5 text-muted">
                    <Icon name="pick" size={24} className="text-muted/40" />
                    <div className="text-xs">还没有数据点</div>
                    <div className="text-2xs leading-4 text-muted/80">
                      校准完成后，切回取点模式在画布上点击
                      <br />
                      点已有标记可选中，{shortcutLabel(deleteShortcut, false)} 删除
                    </div>
                  </div>
                </td>
              </tr>
            ) : (
              points.map((point, index) => {
                const isSelected = selectedSet.has(point.id);
                return (
                  <tr
                    key={point.id}
                    onClick={(event) =>
                      select(
                        event.ctrlKey || event.metaKey
                          ? isSelected
                            ? selected.filter((id) => id !== point.id)
                            : [...selected, point.id]
                          : [point.id],
                      )
                    }
                    className={cx(
                      "group cursor-default border-b border-line/60 tabular-nums",
                      isSelected ? "bg-accent-soft/50" : "hover:bg-black/[0.025]",
                    )}
                  >
                    <td
                      className={cx(
                        "h-[33px] border-b border-line/60 pl-3 pr-2 text-left text-[10.5px]",
                        isSelected ? "font-bold text-accent" : "text-faint",
                      )}
                    >
                      {index + 1}
                    </td>
                    <td className="h-[33px] truncate border-b border-line/60 px-2 text-right text-ink">
                      {formatNumber(point.x)}
                    </td>
                    <td className="h-[33px] truncate border-b border-line/60 px-2 text-right text-ink">
                      {formatNumber(point.y)}
                    </td>
                    <td className="h-[33px] truncate border-b border-line/60 px-2 text-right text-[10.5px] text-muted">
                      {point.err != null ? formatNumber(point.err) : "—"}
                    </td>
                    <td className="h-[33px] truncate border-b border-line/60 pl-2 pr-3 text-right text-[10.5px] text-muted">
                      <span className="group-hover:hidden">
                        {formatInt(point.px)},{formatInt(point.py)}
                      </span>
                      <button
                        className="hidden text-danger group-hover:inline"
                        title="删除这一行"
                        onClick={(event) => {
                          event.stopPropagation();
                          removePoints([point.id]);
                        }}
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-2 flex h-8 shrink-0 items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[10.5px]">
          <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", statusDotClass)} />
          <span className={cx("font-medium", statusLabelClass)}>{statusLabel}</span>
          <span
            className={cx(
              "truncate",
              model && axisAngle !== null && Math.abs(axisAngle) > 0.3
                ? "text-amber-600"
                : "text-muted",
            )}
            title={statusDetail}
          >
            {statusDetail}
          </span>
        </div>
        <button
          className="inline-flex h-8 w-[96px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-line bg-panel text-[11px] text-ink transition-colors hover:border-line-strong hover:bg-black/[0.03] disabled:opacity-40"
          onClick={() => handleExport("csv")}
          disabled={!points.length || exporting}
        >
          <Icon name="export" size={13} />
          导出 CSV
        </button>
        <button
          className="inline-flex h-8 w-[96px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-line bg-panel text-[11px] text-ink transition-colors hover:border-line-strong hover:bg-black/[0.03] disabled:opacity-40"
          onClick={() => handleExport("xlsx")}
          disabled={!points.length || exporting}
        >
          <Icon name="export" size={13} />
          导出 Excel
        </button>
      </div>
    </div>
  );
}
