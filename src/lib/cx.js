// 样式类名拼接工具：cx(...classes)，支持字符串、数字、数组与条件对象
// 例：cx("icon-btn", active && "active") -> "icon-btn active"

function toClassString(value) {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value && typeof value === "object") {
    if (Array.isArray(value)) {
      return value.map(toClassString).filter(Boolean).join(" ");
    }
    const keys = [];
    for (const key in value) if (value[key]) keys.push(key);
    return keys.join(" ");
  }
  return "";
}

export function cx(...values) {
  return values.filter(Boolean).map(toClassString).filter(Boolean).join(" ");
}
