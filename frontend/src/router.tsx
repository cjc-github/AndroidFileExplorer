import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App as AntApp, ConfigProvider } from "antd";
import zhCN from "antd/locale/zh_CN";

import { AppLayout } from "@/layout/AppLayout";
import { MachinesPage } from "@/pages/machines/MachinesPage";
import { SettingsPage } from "@/pages/settings/SettingsPage";
import { DevicesPage } from "@/pages/devices/DevicesPage";
import { FileBrowserPickerPage } from "@/pages/files/FileBrowserPickerPage";
import { FileBrowserPage } from "@/pages/files/FileBrowserPage";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ThemeProvider, useAppTheme } from "@/theme/ThemeProvider";

import "antd/dist/reset.css";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

/**
 * antd 的主题要跟着设置页的选择走，所以 ConfigProvider 得放进 ThemeProvider：
 * 单独抽一个组件，才能用 useAppTheme() 读到当前风格。
 */
function ThemedApp() {
  const { theme } = useAppTheme();
  return (
    <ConfigProvider locale={zhCN} theme={theme.config}>
      <AntApp>
        <AppLayout>
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </AppLayout>
      </AntApp>
    </ConfigProvider>
  );
}

const rootRoute = createRootRoute({
  component: () => (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ThemedApp />
      </ThemeProvider>
    </QueryClientProvider>
  ),
});

/** 远程机器连接配置 */
const machinesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/machines",
  component: MachinesPage,
});

/** 设备资源管理（keyword 来自工作台外壳的顶栏搜索，可刷新/分享） */
const devicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/devices",
  validateSearch: (search: Record<string, unknown>): { keyword?: string } => ({
    keyword:
      typeof search.keyword === "string" && search.keyword
        ? search.keyword
        : undefined,
  }),
  component: DevicesPage,
});

/** 平台设置 */
const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsPage,
});

/** 文件浏览：先选设备 */
const filePickerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/files",
  component: FileBrowserPickerPage,
});

/** 文件浏览：某台设备的文件目录（路径与搜索词同步到 URL，可分享可回退） */
const fileBrowserRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/devices/$uid/files",
  validateSearch: (search: Record<string, unknown>): { path?: string; q?: string } => ({
    path: typeof search.path === "string" && search.path ? search.path : undefined,
    q: typeof search.q === "string" && search.q ? search.q : undefined,
  }),
  component: FileBrowserPage,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  beforeLoad: () => {
    throw redirect({ to: "/devices" });
  },
});

const routeTree = rootRoute.addChildren([
  machinesRoute,
  devicesRoute,
  filePickerRoute,
  fileBrowserRoute,
  settingsRoute,
  indexRoute,
]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultNotFoundComponent: () => (
    <div style={{ padding: 24 }}>页面不存在，请从左侧菜单选择功能。</div>
  ),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
