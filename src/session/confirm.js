// 未保存更改确认弹窗的全局状态与 Promise 调用接口
// 用法：const result = await askSaveConfirm("文件名.png")，用户在弹窗点击后由 resolveSaveConfirm 结束 Promise

import { create } from "zustand";

export const useConfirmStore = create((set) => ({
  ask: null,
  setAsk: (ask) => set({ ask }),
}));

export function askSaveConfirm(name) {
  return new Promise((resolve) => {
    useConfirmStore.getState().setAsk({ name, resolve });
  });
}

export function resolveSaveConfirm(choice) {
  const current = useConfirmStore.getState().ask;
  if (!current) return;
  useConfirmStore.getState().setAsk(null);
  current.resolve(choice);
}
