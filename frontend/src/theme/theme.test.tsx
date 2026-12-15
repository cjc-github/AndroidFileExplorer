import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import {
  DEFAULT_THEME,
  THEMES,
  THEME_STORAGE_KEY,
  findTheme,
  isThemeKey,
  type ThemeKey,
} from "./themes";
import { ThemeProvider, useAppTheme } from "./ThemeProvider";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
});

afterAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    false;
});

describe("主题定义", () => {
  it("每套风格 key 唯一且都带标签与 antd 配置", () => {
    const keys = THEMES.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toEqual([
      "blue",
      "glass",
      "minimal",
      "console",
      "workbench",
      "workbench-dark",
    ]);
    for (const item of THEMES) {
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.hint.length).toBeGreaterThan(0);
      expect(typeof item.config.algorithm).toBe("function");
    }
  });

  it("深浅标记与 colorPrimary 对得上", () => {
    const dark = THEMES.filter((item) => item.dark).map((item) => item.key);
    expect(dark).toEqual(["glass", "console", "workbench-dark"]);
    expect(findTheme("minimal").dark).toBe(false);
    expect(findTheme("blue").config.token?.colorPrimary).toBe("#1668dc");
  });

  it("工作台两套走双主题对照稿的色板（浅蓝 / 深紫）", () => {
    const workbench = findTheme("workbench");
    const workbenchDark = findTheme("workbench-dark");
    expect(workbench.shell).toBe("workbench");
    expect(workbenchDark.shell).toBe("workbench");
    expect(workbench.config.token?.colorPrimary).toBe("#1d6fe8");
    expect(workbenchDark.config.token?.colorPrimary).toBe("#7c5cff");
    expect(workbench.config.token?.colorBgLayout).toBe("#f2f7fe");
    expect(workbenchDark.config.token?.colorBgLayout).toBe("#070a12");
    // 语义色取自对照稿，而不是默认 antd 色板
    expect(workbench.config.token?.colorSuccess).toBe("#12a35a");
    expect(workbenchDark.config.token?.colorSuccess).toBe("#34d399");
  });

  it("未知/空值回落到默认主题", () => {
    expect(DEFAULT_THEME).toBe("blue");
    expect(findTheme("nope").key).toBe(DEFAULT_THEME);
    expect(findTheme(null).key).toBe(DEFAULT_THEME);
    expect(isThemeKey("glass")).toBe(true);
    expect(isThemeKey("Glass")).toBe(false);
  });
});

describe("ThemeProvider", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let api: ReturnType<typeof useAppTheme> | null = null;

  function mount() {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    function Probe() {
      api = useAppTheme();
      return <span>{api.themeKey}</span>;
    }

    act(() => {
      root?.render(
        <ThemeProvider>
          <Probe />
        </ThemeProvider>,
      );
    });
    // 每次渲染都会产生新的 context 值，所以返回取值函数而不是快照对象。
    return () => api as unknown as ReturnType<typeof useAppTheme>;
  }

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    api = null;
    container?.remove();
    container = null;
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    document.documentElement.style.colorScheme = "";
  });

  it("默认用蔚蓝科技，并写到 html[data-theme]", () => {
    mount();
    expect(document.documentElement.dataset.theme).toBe("blue");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("blue");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("切换深色主题会同时更新 data-theme、color-scheme 与 localStorage", () => {
    const ctx = mount();
    act(() => ctx().setThemeKey("glass"));
    expect(document.documentElement.dataset.theme).toBe("glass");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("glass");
    expect(ctx().theme.label).toContain("夜色玻璃");
  });

  it("非法值退回默认主题", () => {
    const ctx = mount();
    act(() => ctx().setThemeKey("whatever" as ThemeKey));
    expect(document.documentElement.dataset.theme).toBe(DEFAULT_THEME);
  });

  it("挂载时读取本地记忆的选择", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "console");
    mount();
    expect(document.documentElement.dataset.theme).toBe("console");
    expect(document.documentElement.style.colorScheme).toBe("dark");
  });
});
