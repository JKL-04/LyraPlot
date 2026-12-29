import test from "node:test";
import assert from "node:assert/strict";
import {
  SHORTCUT_ACTIONS,
  canonicalizeShortcut,
  defaultShortcuts,
  findShortcutAction,
  findShortcutConflict,
  isDefaultShortcuts,
  isValidShortcut,
  matchShortcut,
  parseShortcut,
  sanitizeShortcuts,
  shortcutFromEvent,
  shortcutLabel,
} from "../src/lib/shortcuts.js";
import { useStore } from "../src/store/useStore.js";
import {
  loadSavedShortcuts,
  restoreDefaultShortcuts,
  SHORTCUTS_STORAGE_KEY,
  updateShortcut,
} from "../src/session/actions.js";

test("默认快捷键齐全、合法且互不冲突", () => {
  const defaults = defaultShortcuts();
  assert.equal(Object.keys(defaults).length, SHORTCUT_ACTIONS.length);
  const sigs = SHORTCUT_ACTIONS.map((action) => canonicalizeShortcut(defaults[action.id]));
  assert.equal(new Set(sigs).size, sigs.length);
  for (const action of SHORTCUT_ACTIONS) {
    assert.equal(isValidShortcut(defaults[action.id]), true, action.id);
  }
  assert.equal(isDefaultShortcuts(defaults), true);
});

test("快捷键解析与格式化", () => {
  assert.deepEqual(parseShortcut("Ctrl+Shift+O"), {
    ctrl: true,
    shift: true,
    alt: false,
    key: "O",
  });
  assert.equal(canonicalizeShortcut("ctrl + shift + o"), "Ctrl+Shift+O");
  assert.equal(shortcutLabel("Ctrl+Shift+O"), "Ctrl + Shift + O");
  assert.equal(shortcutLabel("Ctrl+Shift+O", false), "Ctrl+Shift+O");
  assert.equal(shortcutLabel("Delete"), "Del");
  assert.equal(shortcutLabel("Escape"), "Esc");
  assert.equal(canonicalizeShortcut("+"), "+");
  assert.equal(canonicalizeShortcut("Ctrl++"), "Ctrl++");
  assert.equal(parseShortcut("Ctrl++").key, "+");
  assert.equal(parseShortcut("Ctrl++").ctrl, true);
  assert.equal(parseShortcut("?").key, "?");
  assert.equal(canonicalizeShortcut("Shift+V"), "Shift+V");
  assert.equal(canonicalizeShortcut("F5"), "F5");
  assert.equal(parseShortcut("Ctrl+Nope"), null);
});

test("从键盘事件捕获快捷键", () => {
  assert.equal(shortcutFromEvent({ key: "o", ctrlKey: true, shiftKey: true }), "Ctrl+Shift+O");
  assert.equal(shortcutFromEvent({ key: "O", ctrlKey: true, shiftKey: true }), "Ctrl+Shift+O");
  assert.equal(shortcutFromEvent({ key: "?", shiftKey: true }), "?");
  assert.equal(shortcutFromEvent({ key: "+", shiftKey: true }), "+");
  assert.equal(shortcutFromEvent({ key: "V", shiftKey: true }), "Shift+V");
  assert.equal(shortcutFromEvent({ key: "v" }), "V");
  assert.equal(shortcutFromEvent({ key: "Delete" }), "Delete");
  assert.equal(shortcutFromEvent({ key: "Control", ctrlKey: true }), null);
  assert.equal(shortcutFromEvent({ key: " " }), "Space");
});

test("快捷键匹配：修饰键、字母大小写与标点", () => {
  assert.equal(matchShortcut("Ctrl+S", { key: "s", ctrlKey: true }), true);
  assert.equal(matchShortcut("Ctrl+S", { key: "S", ctrlKey: true, shiftKey: true }), false);
  assert.equal(matchShortcut("Ctrl+Shift+S", { key: "S", ctrlKey: true, shiftKey: true }), true);
  assert.equal(matchShortcut("Ctrl+Shift+S", { key: "s", ctrlKey: true }), false);
  assert.equal(matchShortcut("V", { key: "v" }), true);
  assert.equal(matchShortcut("V", { key: "v", ctrlKey: true }), false);
  assert.equal(matchShortcut("V", { key: "V", shiftKey: true }), false);
  assert.equal(matchShortcut("?", { key: "?", shiftKey: true }), true);
  assert.equal(matchShortcut("+", { key: "+", shiftKey: true }), true);
  assert.equal(matchShortcut("+", { key: "=" }), true);
  assert.equal(matchShortcut("-", { key: "-" }), true);
  assert.equal(matchShortcut("Delete", { key: "Delete" }), true);
  assert.equal(matchShortcut("Delete", { key: "Delete", shiftKey: true }), false);
});

test("查找动作与冲突检测（含保留键）", () => {
  const shortcuts = defaultShortcuts();
  assert.equal(findShortcutAction(shortcuts, { key: "v" }), "toolPick");
  assert.equal(findShortcutAction(shortcuts, { key: "s", ctrlKey: true }), "saveProject");
  assert.equal(
    findShortcutAction(shortcuts, { key: "S", ctrlKey: true, shiftKey: true }),
    "saveProjectAs",
  );
  assert.equal(findShortcutAction(shortcuts, { key: "s" }), null);
  assert.equal(findShortcutConflict(shortcuts, "openImage", "Ctrl+S").type, "action");
  assert.equal(findShortcutConflict(shortcuts, "openImage", "Ctrl+S").actionId, "saveProject");
  assert.equal(findShortcutConflict(shortcuts, "openImage", "Ctrl+V").type, "reserved");
  assert.equal(findShortcutConflict(shortcuts, "openImage", "Escape").type, "reserved");
  assert.equal(findShortcutConflict(shortcuts, "openImage", "Space").type, "reserved");
  assert.equal(findShortcutConflict(shortcuts, "openImage", "Ctrl+Alt+P"), null);
  assert.equal(findShortcutConflict(shortcuts, "openImage", "Ctrl+O"), null);
});

test("快捷键配置清洗：非法值与冲突回退默认", () => {
  const s = sanitizeShortcuts({
    openImage: "Ctrl+Alt+P",
    saveProject: "not-a-key",
    toolPick: "F2",
    zoomIn: "Ctrl+V",
  });
  assert.equal(s.openImage, "Ctrl+Alt+P");
  assert.equal(s.saveProject, "Ctrl+S");
  assert.equal(s.toolPick, "F2");
  assert.equal(s.zoomIn, "+");

  const dup = sanitizeShortcuts({ openImage: "V" });
  assert.equal(dup.openImage, "Ctrl+O");
  assert.equal(dup.toolPick, "V");

  const same = sanitizeShortcuts({ openImage: "F2", openProject: "F2" });
  assert.equal(same.openImage, "F2");
  assert.equal(same.openProject, "Ctrl+Shift+O");

  const swap = sanitizeShortcuts({ fitView: "F3", openImage: "0" });
  assert.equal(swap.fitView, "F3");
  assert.equal(swap.openImage, "0");
});

test("store 与 actions：修改快捷键、冲突拒绝与恢复默认", () => {
  useStore.getState().setShortcuts(defaultShortcuts());
  assert.equal(isDefaultShortcuts(useStore.getState().shortcuts), true);

  assert.equal(updateShortcut("toolPick", "F2"), null);
  assert.equal(useStore.getState().shortcuts.toolPick, "F2");
  assert.equal(isDefaultShortcuts(useStore.getState().shortcuts), false);

  const conflict = updateShortcut("toolPan", "F2");
  assert.equal(conflict.type, "action");
  assert.equal(conflict.actionId, "toolPick");
  assert.equal(useStore.getState().shortcuts.toolPan, "H");

  restoreDefaultShortcuts();
  assert.equal(isDefaultShortcuts(useStore.getState().shortcuts), true);
  assert.equal(useStore.getState().shortcuts.toolPick, "V");
});

test("快捷键设置保存在本地存储并在启动时读回", () => {
  const store = new Map();
  const mockStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    value: { localStorage: mockStorage },
    configurable: true,
    writable: true,
  });
  try {
    useStore.getState().setShortcuts(defaultShortcuts());
    assert.equal(updateShortcut("toolPick", "F2"), null);
    assert.equal(JSON.parse(store.get(SHORTCUTS_STORAGE_KEY)).shortcuts.toolPick, "F2");

    // 模拟重新打开程序：状态回到默认后从本地存储读回
    useStore.getState().setShortcuts(defaultShortcuts());
    loadSavedShortcuts();
    assert.equal(useStore.getState().shortcuts.toolPick, "F2");

    // 保存的配置含非法键时仍能清洗回合法值
    store.set(SHORTCUTS_STORAGE_KEY, JSON.stringify({ shortcuts: { toolPick: "bad-key" } }));
    useStore.getState().setShortcuts(defaultShortcuts());
    loadSavedShortcuts();
    assert.equal(useStore.getState().shortcuts.toolPick, "V");

    // 存储内容不是合法 JSON 时不报错，保持默认
    store.set(SHORTCUTS_STORAGE_KEY, "{broken");
    loadSavedShortcuts();
    assert.equal(isDefaultShortcuts(useStore.getState().shortcuts), true);

    restoreDefaultShortcuts();
    assert.equal(isDefaultShortcuts(useStore.getState().shortcuts), true);
    assert.equal(JSON.parse(store.get(SHORTCUTS_STORAGE_KEY)).shortcuts.toolPick, "V");
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else delete globalThis.window;
  }
});
