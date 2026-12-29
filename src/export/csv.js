// CSV 文本导出纯函数（不依赖 DOM / Tauri，可独立运行单元测试）

function formatExportNumber(value) {
  return value != null && Number.isFinite(value) ? Number(value.toPrecision(10)) : "";
}

export function csvHeaderRow(errLabel) {
  return ["#", "X", "Y", `±${errLabel}`, "像素X", "像素Y"];
}

export function pointToCsvRow(point, index) {
  return [
    index + 1,
    formatExportNumber(point.x),
    formatExportNumber(point.y),
    formatExportNumber(point.err),
    formatExportNumber(point.px),
    formatExportNumber(point.py),
  ];
}

export function buildCsvText(points, errLabel = "SE") {
  const lines = [csvHeaderRow(errLabel).join(",")];
  points.forEach((point, index) => {
    lines.push(pointToCsvRow(point, index).join(","));
  });
  return lines.join("\r\n");
}
