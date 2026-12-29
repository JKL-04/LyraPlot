// 快捷键配置：默认值、按键解析与格式化、键盘事件匹配、冲突检测、配置清洗
// 纯函数模块，不依赖浏览器或 Tauri，可直接在 Node 测试中使用

export const SHORTCUT_ACTIONS = [
  { id: "openImage", group: "文件", label: "打开图片", default: "Ctrl+O" },
  { id: "openProject", group: "文件", label: "打开工程", default: "Ctrl+Shift+O" },
  { id: "saveProject", group: "文件", label: "保存工程", default: "Ctrl+S" },
  { id: "saveProjectAs", group: "文件", label: "另存为工程", default: "Ctrl+Shift+S" },
  { id: "exportCsv", group: "文件", label: "导出 CSV", default: "Ctrl+E" },
  { id: "undo", group: "编辑", label: "撤销", default: "Ctrl+Z" },
  { id: "redo", group: "编辑", label: "重做", default: "Ctrl+Y" },
  { id: "deleteSelected", group: "编辑", label: "删除选中的数据点", default: "Delete" },
  { id: "zoomIn", group: "视图", label: "放大（以画面中心）", default: "+" },
  { id: "zoomOut", group: "视图", label: "缩小（以画面中心）", default: "-" },
  { id: "fitView", group: "视图", label: "适应窗口", default: "0" },
  { id: "toggleLoupe", group: "视图", label: "开关像素放大镜", default: "L" },
  { id: "toolPick", group: "工具", label: "取点模式", default: "V" },
  { id: "toolPan", group: "工具", label: "平移模式", default: "H" },
  { id: "toolError", group: "工具", label: "误差棒模式", default: "E" },
  { id: "toggleCalib", group: "工具", label: "切换校准模式", default: "C" },
  { id: "openHelp", group: "工具", label: "打开使用帮助", default: "?" },
];

// 固定操作：属于系统交互，不参与自定义
// （粘贴依赖系统 paste 事件，Esc 关闭弹窗，空格用于按住拖动平移，滚轮与中键是鼠标操作）
export const FIXED_SHORTCUTS = [
  { keys: "Ctrl + V", label: "粘贴剪贴板里的图片" },
  { keys: "拖入文件", label: "直接打开图片" },
  { keys: "Esc", label: "退出校准模式 / 关闭弹窗" },
  { keys: "滚轮", label: "以光标为中心缩放" },
  { keys: "空格 + 拖动", label: "临时平移" },
  { keys: "中键拖动", label: "平移画布" },
];

const MODIFIER_ALIASES = {
  ctrl: "Ctrl",
  control: "Ctrl",
  shift: "Shift",
  alt: "Alt",
  option: "Alt",
};

const SPECIAL_KEY_ALIASES = {
  esc: "Escape",
  escape: "Escape",
  del: "Delete",
  delete: "Delete",
  backspace: "Backspace",
  tab: "Tab",
  enter: "Enter",
  return: "Enter",
  insert: "Insert",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  space: "Space",
  spacebar: "Space",
};

const KEY_DISPLAY = {
  Delete: "Del",
  Escape: "Esc",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Space: "空格",
};

const MODIFIER_EVENT_KEYS = new Set([
  "Control",
  "Shift",
  "Alt",
  "Meta",
  "CapsLock",
  "Dead",
  "Process",
  "Unidentified",
  "OS",
]);

function canonicalKey(token) {
  if (!token) return null;
  if (token.length === 1) {
    if (token === " ") return "Space";
    return /[a-zA-Z]/.test(token) ? token.toUpperCase() : token;
  }
  const special = SPECIAL_KEY_ALIASES[token.toLowerCase()];
  if (special) return special;
  const fn = /^f([1-9]|1[0-2])$/i.exec(token);
  if (fn) return `F${fn[1]}`;
  return null;
}

function buildShortcut({ ctrl, shift, alt, key }) {
  const parts = [];
  if (ctrl) parts.push("Ctrl");
  if (shift) parts.push("Shift");
  if (alt) parts.push("Alt");
  parts.push(key);
  return parts.join("+");
}

export function parseShortcut(value) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  const parts = raw.split("+").map((part) => part.trim());
  let keyToken = parts[parts.length - 1];
  let modTokens = parts.slice(0, -1);
  if (keyToken === "") {
    // 末尾的加号表示按键 "+" 本身（例如 "+" 或 "Ctrl++"）
    keyToken = "+";
    modTokens = modTokens.filter((part) => part !== "");
  } else {
    modTokens = modTokens.filter(Boolean);
  }
  let ctrl = false;
  let shift = false;
  let alt = false;
  for (const token of modTokens) {
    const mod = MODIFIER_ALIASES[token.toLowerCase()];
    if (!mod) return null;
    if (mod === "Ctrl") ctrl = true;
    else if (mod === "Shift") shift = true;
    else alt = true;
  }
  const key = canonicalKey(keyToken);
  if (!key) return null;
  return { ctrl, shift, alt, key };
}

export function canonicalizeShortcut(value) {
  const parsed = parseShortcut(value);
  return parsed ? buildShortcut(parsed) : null;
}

// 用于显示：spaced=true 显示为「Ctrl + Shift + O」，false 显示为「Ctrl+Shift+O」
export function shortcutLabel(shortcut, spaced = true) {
  const parsed = parseShortcut(shortcut);
  if (!parsed) return typeof shortcut === "string" ? shortcut : "";
  const parts = [];
  if (parsed.ctrl) parts.push("Ctrl");
  if (parsed.shift) parts.push("Shift");
  if (parsed.alt) parts.push("Alt");
  const display = KEY_DISPLAY[parsed.key] ?? parsed.key;
  parts.push(display);
  return parts.join(spaced ? " + " : "+");
}

function reservedShortcutMessage(shortcut) {
  const parsed = parseShortcut(shortcut);
  if (!parsed) return null;
  if (parsed.key === "Escape") {
    return "Esc 用于关闭弹窗和退出校准模式，不能设为快捷键";
  }
  if (parsed.key === "Space") {
    return "空格键用于按住拖动平移，不能设为快捷键";
  }
  if (parsed.ctrl && parsed.key === "V" && !parsed.alt) {
    return "Ctrl+V 用于粘贴剪贴板里的图片，不能设为快捷键";
  }
  if (parsed.shift && parsed.key === "Insert" && !parsed.ctrl && !parsed.alt) {
    return "Shift+Insert 用于粘贴剪贴板里的图片，不能设为快捷键";
  }
  return null;
}

function normalizeAssignable(value) {
  if (typeof value !== "string") return null;
  if (reservedShortcutMessage(value)) return null;
  const parsed = parseShortcut(value);
  if (!parsed) return null;
  return buildShortcut(parsed);
}

export function isValidShortcut(value) {
  return normalizeAssignable(value) !== null;
}

// 从键盘事件提取快捷键；只按修饰键或无法识别的按键返回 null
export function shortcutFromEvent(event) {
  if (!event || typeof event.key !== "string") return null;
  const raw = event.key;
  if (MODIFIER_EVENT_KEYS.has(raw)) return null;
  let key = null;
  if (raw === " ") {
    key = "Space";
  } else if (raw.length === 1) {
    key = /[a-zA-Z]/.test(raw) ? raw.toUpperCase() : raw;
  } else {
    key = canonicalKey(raw);
    if (!key) return null;
  }
  const ctrl = Boolean(event.ctrlKey);
  const alt = Boolean(event.altKey);
  let shift = Boolean(event.shiftKey);
  if (key.length === 1 && !/[A-Z]/.test(key)) {
    // 数字和标点的 Shift 已经体现在字符本身（如 ? + _），不再单独记录 Shift
    shift = false;
  }
  if (key === "Space") shift = false;
  return buildShortcut({ ctrl, shift, alt, key });
}

function normalizeEventKey(raw) {
  if (typeof raw !== "string") return null;
  if (raw === " ") return "Space";
  if (raw.length === 1) return /[a-zA-Z]/.test(raw) ? raw.toUpperCase() : raw;
  return canonicalKey(raw);
}

export function matchShortcut(shortcut, event) {
  const parsed = parseShortcut(shortcut);
  if (!parsed || !event || typeof event.key !== "string") return false;
  if (Boolean(event.ctrlKey) !== parsed.ctrl) return false;
  if (Boolean(event.altKey) !== parsed.alt) return false;
  if (Boolean(event.metaKey)) return false;
  const eventKey = normalizeEventKey(event.key);
  if (!eventKey) return false;
  if (parsed.key === "+") {
    // 默认「放大」为 +：主键盘按 = 不按 Shift 也一并接受
    return eventKey === "+" || eventKey === "=";
  }
  if (parsed.key.length === 1) {
    if (/[A-Z]/.test(parsed.key)) {
      return eventKey === parsed.key && Boolean(event.shiftKey) === parsed.shift;
    }
    return eventKey === parsed.key;
  }
  return eventKey === parsed.key && Boolean(event.shiftKey) === parsed.shift;
}

export function findShortcutAction(shortcuts, event) {
  for (const action of SHORTCUT_ACTIONS) {
    if (matchShortcut(shortcuts?.[action.id], event)) return action.id;
  }
  return null;
}

export function defaultShortcuts() {
  const result = {};
  for (const action of SHORTCUT_ACTIONS) result[action.id] = action.default;
  return result;
}

export function findShortcutConflict(shortcuts, actionId, shortcut) {
  const parsed = parseShortcut(shortcut);
  if (!parsed) {
    return { type: "invalid", message: "这个按键不能用作快捷键，换一个" };
  }
  const reserved = reservedShortcutMessage(shortcut);
  if (reserved) {
    return { type: "reserved", message: reserved };
  }
  const canonical = buildShortcut(parsed);
  for (const action of SHORTCUT_ACTIONS) {
    if (action.id === actionId) continue;
    if (canonicalizeShortcut(shortcuts?.[action.id]) === canonical) {
      return {
        type: "action",
        actionId: action.id,
        label: action.label,
        message: `「${shortcutLabel(canonical, true)}」已经用于「${action.label}」，换一个按键`,
      };
    }
  }
  return null;
}

export function sanitizeShortcuts(raw) {
  const result = {};
  for (const action of SHORTCUT_ACTIONS) {
    const value = raw && typeof raw === "object" ? raw[action.id] : undefined;
    result[action.id] = normalizeAssignable(value) ?? action.default;
  }
  // 解决重复：默认值优先保留，其余回退到自己的默认值，直到没有冲突
  for (let guard = 0; guard < SHORTCUT_ACTIONS.length * 2; guard += 1) {
    const groups = new Map();
    for (const action of SHORTCUT_ACTIONS) {
      const sig = canonicalizeShortcut(result[action.id]) ?? result[action.id];
      if (!groups.has(sig)) groups.set(sig, []);
      groups.get(sig).push(action.id);
    }
    let changed = false;
    for (const ids of groups.values()) {
      if (ids.length < 2) continue;
      const keep = ids.find((id) => result[id] === SHORTCUT_ACTIONS.find((a) => a.id === id).default) ?? ids[0];
      for (const id of ids) {
        if (id === keep) continue;
        const fallback = SHORTCUT_ACTIONS.find((a) => a.id === id).default;
        if (result[id] !== fallback) {
          result[id] = fallback;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  return result;
}

export function isDefaultShortcuts(shortcuts) {
  return SHORTCUT_ACTIONS.every(
    (action) => canonicalizeShortcut(shortcuts?.[action.id]) === action.default,
  );
}
