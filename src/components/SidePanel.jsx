// 右侧通高栏（E 方案）：整列通高、无页签；上半校准矩阵表格，下半数据点表始终同屏

import { CalibPanel } from "./CalibPanel.jsx";
import { DataPanel } from "./DataPanel.jsx";

export function SidePanel() {
  return (
    <aside className="flex w-[430px] shrink-0 flex-col border-l border-line bg-[#f4f6fa]">
      <CalibPanel />
      <div className="flex h-3 shrink-0 items-center justify-center border-y border-line bg-[#edf1f7]">
        <span className="h-[3px] w-9 rounded-full bg-[#cbd5e1]" />
      </div>
      <DataPanel />
    </aside>
  );
}
