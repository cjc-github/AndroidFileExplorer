import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Input, Tooltip } from "antd";
import {
  ApiOutlined,
  ClusterOutlined,
  FolderOpenOutlined,
  MoonOutlined,
  SearchOutlined,
  SettingOutlined,
  SunOutlined,
} from "@ant-design/icons";

import { getDeviceStats, getEngineList, getSettings } from "@/api";
import { useAppTheme } from "@/theme/ThemeProvider";

interface MenuEntry {
  to: string;
  label: string;
  icon: ReactNode;
  hint: string;
}

/**
 * The three workspaces of this tool (classic shell: a flat icon rail).
 *
 * The file browser has its own entry: picking a device is the first step of
 * browsing files, and hiding that behind a button inside a table row makes
 * the feature undiscoverable.
 */
const MENU: readonly MenuEntry[] = [
  {
    to: "/machines",
    label: "远程机器",
    icon: <ApiOutlined />,
    hint: "远程机器连接配置",
  },
  {
    to: "/devices",
    label: "设备资源",
    icon: <ClusterOutlined />,
    hint: "设备资源管理",
  },
  {
    to: "/files",
    label: "文件浏览",
    icon: <FolderOpenOutlined />,
    hint: "浏览设备上的文件",
  },
  {
    to: "/settings",
    label: "设置",
    icon: <SettingOutlined />,
    hint: "平台设置",
  },
];

/** 工作台外壳的分组菜单（优化稿的结构：先设备，再机器与文件，系统单独一组）。 */
const WORKBENCH_GROUPS: { title: string; items: readonly MenuEntry[] }[] = [
  {
    title: "工作台",
    items: [
      {
        to: "/devices",
        label: "设备资源",
        icon: <ClusterOutlined />,
        hint: "设备资源管理",
      },
      {
        to: "/machines",
        label: "远程机器",
        icon: <ApiOutlined />,
        hint: "远程机器连接配置",
      },
      {
        to: "/files",
        label: "文件浏览",
        icon: <FolderOpenOutlined />,
        hint: "浏览设备上的文件",
      },
    ],
  },
  {
    title: "系统",
    items: [
      {
        to: "/settings",
        label: "平台设置",
        icon: <SettingOutlined />,
        hint: "平台设置",
      },
    ],
  },
];

const COLLAPSE_STORAGE_KEY = "afe_shell_collapsed";

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function isActive(pathname: string, to: string): boolean {
  if (to === "/files") {
    // Both /files (device picker) and /devices/<uid>/files belong here.
    return pathname.startsWith("/files") || pathname.includes("/files");
  }
  if (to === "/devices") {
    return pathname.startsWith("/devices");
  }
  return pathname.startsWith(to);
}

function pageTitle(pathname: string): string {
  if (pathname.includes("/files")) return "文件浏览";
  if (pathname.startsWith("/devices")) return "设备资源";
  if (pathname.startsWith("/machines")) return "远程机器";
  if (pathname.startsWith("/settings")) return "平台设置";
  return "工作台";
}

export function AppLayout({ children }: { children: ReactNode }) {
  const { theme } = useAppTheme();

  if (theme.shell === "workbench") {
    return <WorkbenchLayout>{children}</WorkbenchLayout>;
  }

  const pathname = useRouterState({ select: (state) => state.location.pathname });

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>Android 文件资源管理器</h1>
        <span className="app-subtitle">设备发现 · 文件浏览 · 拉取上传 · 运行状态监控</span>
      </header>
      <div className="app-body">
        <nav className="app-sider">
          {MENU.map((item) => (
            <Tooltip key={item.to} title={item.hint} placement="right">
              <Link
                to={item.to}
                className={isActive(pathname, item.to) ? "sider-item sider-item-active" : "sider-item"}
              >
                <span className="sider-icon">{item.icon}</span>
                <span className="sider-label">{item.label}</span>
              </Link>
            </Tooltip>
          ))}
        </nav>
        <main className="app-main">{children}</main>
      </div>
    </div>
  );
}

/**
 * 工作台外壳：左侧分组可折叠菜单 + 顶栏（面包屑 / 全局搜索 / 自动刷新 / 深浅切换）。
 *
 * 侧栏折叠状态记在 localStorage；顶栏的设备数、机器数用的是页面同一批 query key，
 * 不会额外打接口。
 */
function WorkbenchLayout({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const { theme, setThemeKey } = useAppTheme();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [keyword, setKeyword] = useState("");

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      // 存不下就只影响本次会话。
    }
  }, [collapsed]);

  const statsQuery = useQuery({
    queryKey: ["devices", "stats"],
    queryFn: getDeviceStats,
    staleTime: 15_000,
  });
  const enginesQuery = useQuery({
    queryKey: ["engines"],
    queryFn: getEngineList,
    staleTime: 15_000,
  });
  // 后台自动同步间隔（0 = 关闭）。顶栏那颗灯必须反映真实设置，不能写死。
  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
    staleTime: 30_000,
  });
  const autoSyncSeconds = settingsQuery.data?.auto_sync_seconds ?? 0;

  const badges: Record<string, number | undefined> = {
    "/devices": statsQuery.data?.total,
    "/machines": enginesQuery.data?.length,
  };

  const submitSearch = () => {
    const value = keyword.trim();
    navigate({ to: "/devices", search: value ? { keyword: value } : {} });
  };

  return (
    <div className="wb-shell" data-collapsed={collapsed ? "true" : "false"}>
      <aside className="wb-side">
        <div className="wb-brand">
          <span className="wb-logo">AFE</span>
          <span className="wb-brand-txt">
            <b>AFE</b>
            <span>Android 文件资源管理器</span>
          </span>
          <button
            type="button"
            className="wb-toggle"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "展开侧栏" : "折叠侧栏"}
            title={collapsed ? "展开侧栏" : "折叠侧栏"}
          >
            {collapsed ? "»" : "«"}
          </button>
        </div>

        {WORKBENCH_GROUPS.map((group) => (
          <div key={group.title}>
            <div className="wb-group">{group.title}</div>
            <nav className="wb-nav" aria-label={group.title}>
              {group.items.map((item) => {
                const badge = badges[item.to];
                return (
                  <Tooltip key={item.to} title={collapsed ? item.label : item.hint} placement="right">
                    <Link
                      to={item.to}
                      className={isActive(pathname, item.to) ? "is-on" : undefined}
                    >
                      <span className="wb-ico">{item.icon}</span>
                      <span className="wb-txt">{item.label}</span>
                      {badge === undefined ? null : <span className="wb-badge">{badge}</span>}
                    </Link>
                  </Tooltip>
                );
              })}
            </nav>
          </div>
        ))}

        <div className="wb-side-foot">
          <span className={statsQuery.isError ? "wb-health is-bad" : "wb-health"}>
            <i />
            <span>{statsQuery.isError ? "后端连接异常" : "后端服务正常"}</span>
          </span>
          <span className="wb-ver">AFE · 本地部署</span>
        </div>
      </aside>

      <div className="wb-main">
        <header className="wb-topbar">
          <div className="wb-crumb">
            工作台<span className="sep">/</span>
            <b>{pageTitle(pathname)}</b>
          </div>
          <div className="wb-actions">
            <Input
              className="wb-search"
              allowClear
              prefix={<SearchOutlined />}
              placeholder="搜索设备：名称 / 型号 / 序列号"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              onPressEnter={submitSearch}
            />
            <Tooltip
              title={
                autoSyncSeconds > 0
                  ? `后台每 ${autoSyncSeconds} 秒自动发现一次设备`
                  : "后台自动同步已关闭（可在平台设置里打开）"
              }
            >
              <span
                className={
                  autoSyncSeconds > 0 ? "wb-pill" : "wb-pill is-off"
                }
              >
                <i />
                {autoSyncSeconds > 0 ? `自动刷新 ${autoSyncSeconds}s` : "手动刷新"}
              </span>
            </Tooltip>
            <Tooltip title={theme.dark ? "切到浅色工作台" : "切到深色工作台"}>
              <button
                type="button"
                className="wb-icon-btn"
                onClick={() => setThemeKey(theme.dark ? "workbench" : "workbench-dark")}
                aria-label="切换深浅主题"
              >
                {theme.dark ? <SunOutlined /> : <MoonOutlined />}
              </button>
            </Tooltip>
            <span className="wb-avatar" title="当前用户">
              AFE
            </span>
          </div>
        </header>
        <main className="wb-content">{children}</main>
      </div>
    </div>
  );
}
