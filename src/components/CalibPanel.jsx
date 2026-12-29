// 校准面板（E 方案上半区）：3 行校准矩阵表格 + 标题行内的一键拉直按钮（自动直角对齐，不手选原点）；不再有独立页签和底部状态栏

import { useShallow } from "zustand/react/shallow";
import { cx } from "../lib/cx.js";
import { PLOT_TYPE_OPTIONS } from "../lib/plotGuide.js";
import { CALIB_POINT_COUNT, orthogonalizeCalibPoints } from "../model.js";
import { useCalibPoints, usePlotType, useStore } from "../store/useStore.js";
import { Icon } from "./Icons.jsx";
import { NumberInput } from "./ui.jsx";

export function CalibPanel() {
  const calibPoints = useCalibPoints();
  const plotType = usePlotType();
  const {
    setPlotType,
    updateCalibPoint,
    removeCalibPoint,
    orthogonalizeCalib,
    clearCalib,
    notify,
  } = useStore(
    useShallow((s) => ({
      setPlotType: s.setPlotType,
      updateCalibPoint: s.updateCalibPoint,
      removeCalibPoint: s.removeCalibPoint,
      orthogonalizeCalib: s.orthogonalizeCalib,
      clearCalib: s.clearCalib,
      notify: s.notify,
    })),
  );

  const placedCount = Math.min(calibPoints.length, CALIB_POINT_COUNT);
  const slots = Array.from(
    { length: CALIB_POINT_COUNT },
    (_, index) => calibPoints[index] ?? null,
  );
  const preview = placedCount >= CALIB_POINT_COUNT ? orthogonalizeCalibPoints(calibPoints) : null;
  const alreadyAligned = Boolean(preview) && preview.changes.length === 0;
  const canAlign = Boolean(preview) && !alreadyAligned;

  const handleAlign = () => {
    if (!canAlign) return;
    const result = orthogonalizeCalib();
    if (!result.ok) {
      notify("先放好 3 个不共线的校准点，再拉直成直角", "error");
      return;
    }
    if (!result.changes.length) {
      notify("三个点已经是直角，无需调整");
      return;
    }
    notify(
      `已拉直：点 ${result.cornerIndex + 1} 为直角，点 ${result.horizontalIndex + 1} 贴齐水平、点 ${result.verticalIndex + 1} 贴齐垂直`,
    );
  };

  const alignTitle = preview
    ? alreadyAligned
      ? "三个点已经成直角，无需调整"
      : `直角点：点 ${preview.cornerIndex + 1}；把点 ${preview.horizontalIndex + 1} 贴齐水平、点 ${preview.verticalIndex + 1} 贴齐垂直`
    : placedCount >= CALIB_POINT_COUNT
      ? "三个点几乎在一条直线上，无法拉直成直角"
      : "放满 3 个点后可一键拉直成直角";

  return (
    <div className="shrink-0 px-3.5 pb-2.5 pt-[10px]">
      <div className="mb-2 flex h-7 items-center gap-2">
        <div className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-ink">
          <Icon name="calibrate" size={14} className="text-accent" />
          三点校准
        </div>
        <span className="shrink-0" title={alignTitle}>
          <button
            type="button"
            onClick={handleAlign}
            disabled={!canAlign}
            className={cx(
              "flex h-6 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[10.5px] font-semibold transition-colors",
              alreadyAligned
                ? "cursor-default border border-emerald-200 bg-emerald-50 text-emerald-700"
                : canAlign
                  ? "bg-accent text-white shadow-sm hover:bg-accent/90"
                  : "border border-line bg-black/[0.03] text-faint",
            )}
          >
            <Icon name={alreadyAligned ? "check" : "align"} size={12} />
            {alreadyAligned ? "已拉直" : "一键拉直"}
          </button>
        </span>
        <div className="ml-auto flex items-center gap-0.5 rounded-lg bg-[#e9eef6] p-0.5">
          {PLOT_TYPE_OPTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              data-active={plotType === item.id ? "true" : undefined}
              onClick={() => setPlotType(item.id)}
              title={item.hint.when}
              className={cx(
                "flex h-6 items-center whitespace-nowrap rounded-md px-2 text-[10.5px] transition-colors",
                plotType === item.id
                  ? "bg-panel font-semibold text-accent shadow-sm"
                  : "text-muted hover:text-ink",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={clearCalib}
          disabled={!calibPoints.length}
          title="清空 3 个校准点重来"
          className="whitespace-nowrap text-[10px] text-muted transition-colors hover:text-danger disabled:opacity-40"
        >
          清空
        </button>
      </div>

      <div className="overflow-hidden rounded-[10px] border border-line bg-panel">
        <table className="w-full table-fixed border-collapse">
          <colgroup>
            <col className="w-[28px]" />
            <col />
            <col />
            <col />
            <col />
            <col className="w-[28px]" />
          </colgroup>
          <thead>
            <tr className="bg-[#f8fafc] text-[10px] text-muted">
              <th className="h-[26px] border-b border-line px-1.5 text-center font-medium">#</th>
              <th className="h-[26px] border-b border-line px-1.5 text-left font-medium">像素 X</th>
              <th className="h-[26px] border-b border-line px-1.5 text-left font-medium">像素 Y</th>
              <th className="h-[26px] border-b border-line px-1.5 text-left font-medium">实际 X</th>
              <th className="h-[26px] border-b border-line px-1.5 text-left font-medium">实际 Y</th>
              <th className="h-[26px] border-b border-line" />
            </tr>
          </thead>
          <tbody>
            {slots.map((point, index) => {
              const placed = Boolean(point);
              const isLast = index === CALIB_POINT_COUNT - 1;
              const tdClass = cx(
                "border-b border-line/70 px-1.5 py-[5px]",
                isLast && "border-b-0",
              );
              return (
                <tr key={index}>
                  <td className={cx(tdClass, "text-center")}>
                    <span
                      className={cx(
                        "mx-auto flex h-5 w-5 items-center justify-center rounded-md border text-[10px] font-bold tabular-nums",
                        placed
                          ? "border-orange-200 bg-orange-50 text-orange-600"
                          : "border-line bg-black/[0.03] text-faint",
                      )}
                    >
                      {index + 1}
                    </span>
                  </td>
                  <td className={tdClass}>
                    <NumberInput
                      className="field-cell"
                      value={placed ? point.px : undefined}
                      disabled={!placed}
                      precision={6}
                      placeholder="—"
                      onChange={(val) => updateCalibPoint(index, { px: val })}
                    />
                  </td>
                  <td className={tdClass}>
                    <NumberInput
                      className="field-cell"
                      value={placed ? point.py : undefined}
                      disabled={!placed}
                      precision={6}
                      placeholder="—"
                      onChange={(val) => updateCalibPoint(index, { py: val })}
                    />
                  </td>
                  <td className={tdClass}>
                    <NumberInput
                      className="field-cell"
                      value={placed ? point.dx : undefined}
                      disabled={!placed}
                      placeholder="—"
                      onChange={(val) => updateCalibPoint(index, { dx: val })}
                    />
                  </td>
                  <td className={tdClass}>
                    <NumberInput
                      className="field-cell"
                      value={placed ? point.dy : undefined}
                      disabled={!placed}
                      placeholder="—"
                      onChange={(val) => updateCalibPoint(index, { dy: val })}
                    />
                  </td>
                  <td className={cx(tdClass, "px-0 text-center")}>
                    <button
                      type="button"
                      disabled={!placed}
                      title={`删除校准点 ${index + 1}`}
                      aria-label={`删除校准点 ${index + 1}`}
                      onClick={() => removeCalibPoint(index)}
                      className="mx-auto flex h-6 w-6 items-center justify-center rounded-md text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:pointer-events-none disabled:opacity-30"
                    >
                      <Icon name="close" size={13} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
