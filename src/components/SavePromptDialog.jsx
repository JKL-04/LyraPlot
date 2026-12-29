// 未保存更改确认弹窗：提供「保存 / 不保存 / 取消」三个选择，支持 Esc（取消）与 Enter（保存）

import * as React from "react";
import { resolveSaveConfirm, useConfirmStore } from "../session/confirm.js";

export function SavePromptDialog() {
  const ask = useConfirmStore((state) => state.ask);

  React.useEffect(() => {
    if (!ask) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        resolveSaveConfirm("cancel");
      } else if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        resolveSaveConfirm("save");
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [ask]);

  if (!ask) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/20 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) resolveSaveConfirm("cancel");
      }}
    >
      <div className="w-[360px] rounded-xl border border-line bg-panel p-4 shadow-xl">
        <div className="text-sm font-medium text-ink">是否保存「{ask.name}」的修改？</div>
        <p className="mt-1.5 text-xs leading-5 text-muted">
          如果选择不保存，本次的校准与数据点将会丢失。
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            className="h-8 rounded-lg border border-line px-3 text-xs text-ink transition-colors hover:bg-black/[0.03]"
            onClick={() => resolveSaveConfirm("cancel")}
          >
            取消
          </button>
          <button
            className="h-8 rounded-lg border border-line px-3 text-xs text-danger transition-colors hover:bg-danger/5"
            onClick={() => resolveSaveConfirm("discard")}
          >
            不保存
          </button>
          <button
            className="h-8 rounded-lg bg-accent px-3 text-xs font-medium text-white transition-colors hover:bg-accent/90"
            onClick={() => resolveSaveConfirm("save")}
            autoFocus
          >
            保存
          </button>
        </div>
      </div>
    </div>
  );
}
