import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  DEFAULT_THEME,
  THEMES,
  THEME_STORAGE_KEY,
  findTheme,
  isThemeKey,
  type ThemeKey,
  type ThemeOption,
} from "./themes";

interface ThemeContextValue {
  themeKey: ThemeKey;
  theme: ThemeOption;
  setThemeKey: (key: ThemeKey) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredTheme(): ThemeKey {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeKey(stored) ? stored : DEFAULT_THEME;
  } catch {
    // 隐私模式 / 禁用 localStorage：退回默认主题，不影响使用。
    return DEFAULT_THEME;
  }
}

/**
 * 应用级主题状态。
 *
 * 选择写进 localStorage 并同步到 `<html data-theme="...">`：antd 组件读
 * ConfigProvider，应用自己的骨架读 styles.css 里按 `[data-theme]` 覆盖的变量，
 * 两条链路都从这一个值出发，界面才不会一半深一半浅。
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themeKey, setThemeKeyState] = useState<ThemeKey>(readStoredTheme);
  const theme = useMemo(() => findTheme(themeKey), [themeKey]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme.key;
    root.style.colorScheme = theme.dark ? "dark" : "light";
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme.key);
    } catch {
      // 存不下就只在本次会话生效。
    }
  }, [theme]);

  const setThemeKey = useCallback((key: ThemeKey) => {
    setThemeKeyState(isThemeKey(key) ? key : DEFAULT_THEME);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ themeKey: theme.key, theme, setThemeKey }),
    [theme, setThemeKey],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useAppTheme 必须在 ThemeProvider 内使用");
  }
  return context;
}

export { THEMES, type ThemeKey, type ThemeOption };
