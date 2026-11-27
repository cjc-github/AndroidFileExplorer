import { theme as antdTheme, type ThemeConfig } from "antd";

/** 界面风格的可选值；顺序即设置页下拉框的顺序。 */
export type ThemeKey =
  | "blue"
  | "glass"
  | "minimal"
  | "console"
  | "workbench"
  | "workbench-dark";

/** 外壳形态：经典（顶栏 + 图标侧栏）或工作台（分组可折叠侧栏 + 顶栏）。 */
export type ShellKind = "classic" | "workbench";

export interface ThemeOption {
  key: ThemeKey;
  label: string;
  hint: string;
  /** 深色主题：<html> 的 color-scheme 也要跟着切，原生控件才不会刺眼。 */
  dark: boolean;
  /** 决定 AppLayout 渲染哪套外壳。 */
  shell: ShellKind;
  /** 设置页下拉框里的小色样（底色 + 主色），避免只靠名字猜风格。 */
  preview: { surface: string; brand: string };
  /** 传给 antd ConfigProvider 的主题配置。 */
  config: ThemeConfig;
}

/**
 * 可选的界面风格。
 *
 * 颜色分两处：这里给 antd 组件（表格、卡片、表单、弹窗），`styles.css` 里的
 * `--*` 变量给应用自己的骨架（顶栏、侧边菜单、hero、卡片壳）。两边的色板要
 * 一起改，否则会出现「表格已经是深色、页面还是白的」这种半截效果。
 *
 * shell=workbench 的两套来自 11 月那份独立静态稿（optimized-ui.html）：除了
 * 配色，连外壳一起换 —— 分组可折叠侧栏、带面包屑 / 搜索 / 自动刷新 / 主题按钮
 * 的顶栏、页头 KPI 卡片。
 */
export const THEMES: ThemeOption[] = [
  {
    key: "blue",
    label: "蔚蓝科技（浅色）",
    hint: "默认主题：白底 + 品牌蓝，信息密度均衡",
    dark: false,
    shell: "classic",
    preview: { surface: "#ffffff", brand: "#1668dc" },
    config: {
      algorithm: antdTheme.defaultAlgorithm,
      token: { colorPrimary: "#1668dc" },
    },
  },
  {
    key: "glass",
    label: "夜色玻璃（深色）",
    hint: "深底 + 冷光蓝，夜间值守不刺眼",
    dark: true,
    shell: "classic",
    preview: { surface: "#111827", brand: "#4c8dff" },
    config: {
      algorithm: antdTheme.darkAlgorithm,
      token: {
        colorPrimary: "#4c8dff",
        colorBgBase: "#0b1020",
        colorBgLayout: "#0b1020",
        colorBgContainer: "#111827",
        colorBorder: "#243044",
      },
    },
  },
  {
    key: "minimal",
    label: "极简工作台（浅色）",
    hint: "灰白底 + 近黑点缀，弱化装饰、突出数据",
    dark: false,
    shell: "classic",
    preview: { surface: "#ffffff", brand: "#111827" },
    config: {
      algorithm: antdTheme.defaultAlgorithm,
      token: {
        colorPrimary: "#111827",
        colorBgLayout: "#fafafa",
        borderRadius: 8,
      },
    },
  },
  {
    key: "console",
    label: "运维控制台（深色）",
    hint: "石墨底 + 青色高亮，接近终端观感",
    dark: true,
    shell: "classic",
    preview: { surface: "#111820", brand: "#22d3ee" },
    config: {
      algorithm: antdTheme.darkAlgorithm,
      token: {
        colorPrimary: "#22d3ee",
        colorBgBase: "#0d1117",
        colorBgLayout: "#0d1117",
        colorBgContainer: "#111820",
        colorBorder: "#22303f",
        borderRadius: 6,
      },
    },
  },
  {
    key: "workbench",
    label: "AFE 工作台（浅色）",
    hint: "优化稿外壳：可折叠分组侧栏 + 顶栏（面包屑 / 搜索 / 自动刷新）+ 页头 KPI 卡片",
    dark: false,
    shell: "workbench",
    preview: { surface: "#ffffff", brand: "#1668dc" },
    config: {
      algorithm: antdTheme.defaultAlgorithm,
      token: { colorPrimary: "#1668dc", borderRadius: 10 },
    },
  },
  {
    key: "workbench-dark",
    label: "AFE 工作台（深色）",
    hint: "同上，深色版；顶栏的太阳 / 月亮在两套工作台之间切换",
    dark: true,
    shell: "workbench",
    preview: { surface: "#111827", brand: "#4c8dff" },
    config: {
      algorithm: antdTheme.darkAlgorithm,
      token: {
        colorPrimary: "#4c8dff",
        colorBgBase: "#0b1020",
        colorBgLayout: "#0b1020",
        colorBgContainer: "#111827",
        colorBorder: "#243044",
        borderRadius: 10,
      },
    },
  },
];

export const DEFAULT_THEME: ThemeKey = "blue";

/** 浏览器本地记住选择；换浏览器/换机器会回到默认值。 */
export const THEME_STORAGE_KEY = "afe_theme";

export function isThemeKey(value: unknown): value is ThemeKey {
  return THEMES.some((item) => item.key === value);
}

export function findTheme(key: string | null | undefined): ThemeOption {
  return THEMES.find((item) => item.key === key) ?? THEMES[0];
}
