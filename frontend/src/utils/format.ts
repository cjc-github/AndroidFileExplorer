/** Formatting helpers shared by the pages. */

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "-";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(1)} ${units[unitIndex]}`;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined) return "-";
  return `${value.toFixed(1)}%`;
}

export function formatTime(value: string | null | undefined): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("zh-CN", { hour12: false });
}

/**
 * 解析**服务器**的时间戳。
 *
 * 后端按 UTC 存时间，但序列化成不带时区的 ISO 串。浏览器会把这种串当本地
 * 时间解析，于是东八区下所有时间都早 8 小时（「刚刚」变成「8 小时前」）。
 * 这里显式补上 Z，让它按 UTC 解释。
 *
 * 已经带时区（结尾 Z 或 ±HH:MM）的串原样解析。
 */
export function parseServerDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const raw = value.trim();
  // 已经有时区信息就不要改写。
  if (/([zZ]|[+-]\d{2}:?\d{2})$/.test(raw)) {
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  // 朴素 ISO：当作 UTC。
  const date = new Date(`${raw}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 服务器时间戳的本地显示（按 UTC 正确解析后再转本地时区）。 */
export function formatServerTime(value: string | null | undefined): string {
  const date = parseServerDate(value);
  if (!date) return "-";
  return date.toLocaleString("zh-CN", { hour12: false });
}

/**
 * 相对时间（"3 分钟前"）。
 *
 * 设备/机器的「最后探测」是历史值：机器断了以后这个时间不会变，光看绝对
 * 时间戳要自己算差，扫一眼看不出「这是多久以前的数据」。这里给出人类可读的
 * 相对时间，配合绝对时间戳一起显示。
 */
export function formatRelativeTime(
  value: string | null | undefined,
  now: Date = new Date(),
): string {
  const date = parseServerDate(value);
  if (!date) return "-";

  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  // 时钟偏差或未来时间：只说「刚刚」，不显示负数。
  if (seconds < 5) return "刚刚";
  if (seconds < 60) return `${seconds} 秒前`;

  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟前`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;

  const days = Math.round(hours / 24);
  if (days < 30) return `${days} 天前`;

  const months = Math.round(days / 30);
  if (months < 12) return `${months} 个月前`;

  return `${Math.round(months / 12)} 年前`;
}
