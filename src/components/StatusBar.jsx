// 底部状态栏（只覆盖画布宽度）：图片名、尺寸、缩放、光标像素与数据坐标

import { applyCalibration, formatInt, formatNumber } from "../model.js";
import { useStore } from "../store/useStore.js";
import { StatusDivider, StatusItem } from "./ui.jsx";

export function StatusBar() {
  const fileName = useStore((s) => s.fileName);
  const imageSize = useStore((s) => s.imageSize);
  const zoom = useStore((s) => s.view.zoom);
  const cursor = useStore((s) => s.cursor);
  const model = useStore((s) => s.model);
  const dataPos = model && cursor ? applyCalibration(model, cursor.px, cursor.py) : null;

  return (
    <footer className="flex h-7 shrink-0 items-center gap-3 border-t border-line bg-panel px-3 text-2xs">
      <StatusItem label="图片" value={fileName || "未打开"} wide />
      <StatusDivider />
      <StatusItem
        label="尺寸"
        value={imageSize.w ? `${imageSize.w} × ${imageSize.h}` : "—"}
      />
      <StatusDivider />
      <StatusItem label="缩放" value={`${(zoom * 100).toFixed(zoom < 1 ? 1 : 0)}%`} />
      <StatusDivider />
      <StatusItem
        label="像素"
        value={cursor ? `${formatInt(cursor.px)}, ${formatInt(cursor.py)}` : "—"}
      />
      <StatusDivider />
      <StatusItem
        label="数据"
        value={dataPos ? `${formatNumber(dataPos.x)}, ${formatNumber(dataPos.y)}` : "—"}
      />
    </footer>
  );
}
