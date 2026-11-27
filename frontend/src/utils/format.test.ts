import { describe, expect, it } from "vitest";

import {
  formatBytes,
  formatPercent,
  formatRelativeTime,
  formatServerTime,
  formatTime,
  parseServerDate,
} from "./format";

describe("formatBytes", () => {
  it("passes null through as a dash", () => {
    expect(formatBytes(null)).toBe("-");
    expect(formatBytes(undefined)).toBe("-");
  });

  it("keeps small values in bytes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
  });

  it("scales up the unit ladder", () => {
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(1024 * 1024 * 1024)).toBe("1.0 GB");
  });

  it("never leaves the last unit", () => {
    // 4 PB is beyond the ladder; it must clamp, not crash.
    expect(formatBytes(4 * 1024 ** 5)).toMatch(/TB$/);
  });
});

describe("formatPercent", () => {
  it("passes null through as a dash", () => {
    expect(formatPercent(null)).toBe("-");
  });

  it("formats one decimal", () => {
    expect(formatPercent(12.34)).toBe("12.3%");
  });
});

describe("formatTime", () => {
  it("passes empty values through as a dash", () => {
    expect(formatTime(null)).toBe("-");
    expect(formatTime("")).toBe("-");
  });

  it("rejects garbage instead of printing 'Invalid Date'", () => {
    expect(formatTime("not-a-date")).toBe("-");
  });

  it("formats a real ISO timestamp", () => {
    const text = formatTime("2024-01-02T13:45:00");
    expect(text).toContain("2024");
    expect(text).not.toBe("-");
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-11-27T12:00:00Z");

  it("passes empty values through as a dash", () => {
    expect(formatRelativeTime(null, now)).toBe("-");
    expect(formatRelativeTime("", now)).toBe("-");
    expect(formatRelativeTime("not-a-date", now)).toBe("-");
  });

  it("reports seconds, minutes, hours and days", () => {
    expect(formatRelativeTime("2026-11-27T11:59:30Z", now)).toBe("30 秒前");
    expect(formatRelativeTime("2026-11-27T11:55:00Z", now)).toBe("5 分钟前");
    expect(formatRelativeTime("2026-11-27T09:00:00Z", now)).toBe("3 小时前");
    expect(formatRelativeTime("2026-11-20T12:00:00Z", now)).toBe("7 天前");
  });

  it("never shows a negative age for a future timestamp", () => {
    expect(formatRelativeTime("2026-11-27T12:00:10Z", now)).toBe("刚刚");
  });

  it("scales up to months and years", () => {
    expect(formatRelativeTime("2026-08-27T12:00:00Z", now)).toBe("3 个月前");
    expect(formatRelativeTime("2024-11-27T12:00:00Z", now)).toBe("2 年前");
  });

  it("reads a naive server timestamp as UTC, not as local time", () => {
    // 后端就是这样存的：UTC，但不带时区后缀。
    // 东八区的浏览器若按本地时间解析，会得出「8 小时前」这种错误结论。
    const naive = "2026-11-27T09:29:18.680441";
    // 41 秒的差距：按本地时间解析会变成 8 小时前。
    expect(formatRelativeTime(naive, new Date("2026-11-27T09:30:00Z"))).toBe(
      "41 秒前",
    );
    expect(formatRelativeTime(naive, new Date("2026-11-27T12:00:00Z"))).toBe(
      "3 小时前",
    );
  });
});

describe("parseServerDate", () => {
  it("treats a naive timestamp as UTC", () => {
    const date = parseServerDate("2026-11-27T09:29:18.680441");
    expect(date?.toISOString()).toBe("2026-11-27T09:29:18.680Z");
  });

  it("keeps an explicit timezone", () => {
    const date = parseServerDate("2026-11-27T09:29:18+02:00");
    expect(date?.toISOString()).toBe("2026-11-27T07:29:18.000Z");
  });

  it("rejects garbage", () => {
    expect(parseServerDate("not-a-date")).toBeNull();
    expect(parseServerDate(null)).toBeNull();
    expect(parseServerDate("")).toBeNull();
  });
});

describe("formatServerTime", () => {
  it("passes empty values through as a dash", () => {
    expect(formatServerTime(null)).toBe("-");
    expect(formatServerTime("not-a-date")).toBe("-");
  });

  it("renders the UTC instant in the browser's local zone", () => {
    // 与 formatTime 不同：formatTime 是给设备本地时间用的，保持朴素解析。
    const text = formatServerTime("2026-11-27T09:29:18.680441");
    expect(text).not.toBe("-");
    expect(text).toContain("2026");
  });
});
