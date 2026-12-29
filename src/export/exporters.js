// 导出文件落地：CSV（带 UTF-8 BOM 防 Excel 中文乱码）与 Excel 工作簿导出
// xlsx 库体积较大（约 400 KB），改为导出 Excel 时再动态加载，加快软件启动并减小主包体积。

import { ipcBridge } from "../ipc/bridge.js";
import { buildCsvText, csvHeaderRow, pointToCsvRow } from "./csv.js";

export async function exportCsv(points, baseName, errLabel = "SE") {
  const bytes = new TextEncoder().encode("\uFEFF" + buildCsvText(points, errLabel));
  return ipcBridge.saveFileDialog({
    defaultName: `${baseName}.csv`,
    filters: [{ name: "CSV 表格", extensions: ["csv"] }],
    bytes,
  });
}

export async function exportExcel(points, baseName, errLabel = "SE") {
  const xlsxModule = await import("xlsx");
  const XLSX = xlsxModule.utils ? xlsxModule : xlsxModule.default;
  const rows = points.map((point, index) => pointToCsvRow(point, index));
  const sheet = XLSX.utils.aoa_to_sheet([csvHeaderRow(errLabel), ...rows]);
  sheet["!cols"] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 16 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "数据");
  const output = XLSX.write(workbook, { type: "array", bookType: "xlsx" });

  return ipcBridge.saveFileDialog({
    defaultName: `${baseName}.xlsx`,
    filters: [{ name: "Excel 工作簿", extensions: ["xlsx"] }],
    bytes: new Uint8Array(output),
  });
}
