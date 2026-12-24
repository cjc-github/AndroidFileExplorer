import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "antd";

import {
  deleteEngine,
  getDevicePage,
  getDeviceStats,
  getEngineList,
  refreshEngines,
  restoreLocalEngine,
} from "@/api";
import type { Engine } from "@/api/types";
import { MachinesPage } from "./MachinesPage";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/api", () => ({
  adbConnectDevice: vi.fn(),
  connectDevice: vi.fn(),
  createEngine: vi.fn(),
  deleteEngine: vi.fn(),
  disconnectDevice: vi.fn(),
  getDevicePage: vi.fn(),
  getDeviceStats: vi.fn(),
  getEngineList: vi.fn(),
  refreshEngines: vi.fn(),
  restoreLocalEngine: vi.fn(),
  testEngine: vi.fn(),
  tryRootDevice: vi.fn(),
  unRootDevice: vi.fn(),
  updateDeviceAlias: vi.fn(),
  updateEngine: vi.fn(),
}));

vi.mock("@/hooks/useFillHeight", () => ({
  useFillHeight: () => ({ ref: () => {}, height: 480 }),
}));

const themeState = vi.hoisted(() => ({ shell: "classic" as "classic" | "workbench" }));

vi.mock("@/theme/ThemeProvider", () => ({
  useAppTheme: () => ({ theme: { shell: themeState.shell } }),
}));

const makeEngine = (id: number, overrides: Partial<Engine> = {}): Engine => ({
  id,
  name: `machine-${id}`,
  host: `10.0.0.${id}`,
  port: 12345,
  kind: "remote",
  ssh_username: null,
  ssh_port: 22,
  has_ssh_password: false,
  adb_path: null,
  status: "connected",
  last_error: null,
  last_seen: "2026-12-15T06:00:00",
  created_at: "2026-12-15T06:00:00",
  updated_at: "2026-12-15T06:00:00",
  device_count: 0,
  ...overrides,
});

const engines = Array.from({ length: 12 }, (_, i) =>
  makeEngine(i + 1, i === 0 ? { kind: "local", name: "本机", host: "127.0.0.1", port: 5037 } : {}),
);

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function waitFor(check: () => void, timeout = 1500) {
  const start = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() - start > timeout) throw error;
      await settle();
    }
  }
}

async function renderPage() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await act(async () => {
    root?.render(
      <QueryClientProvider client={client}>
        <App>
          <MachinesPage />
        </App>
      </QueryClientProvider>,
    );
  });
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
  if (!window.matchMedia) {
    window.matchMedia = () =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    false;
  vi.unstubAllGlobals();
});

afterEach(async () => {
  themeState.shell = "classic";
  await act(async () => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("MachinesPage", () => {
  it("paginates machines 10 per page and keeps the list columns", async () => {
    vi.mocked(getEngineList).mockResolvedValue(engines);
    vi.mocked(getDeviceStats).mockResolvedValue({
      total: 7,
      online: 5,
      offline: 1,
      unauthorized: 1,
      permission_denied: 0,
      error: 0,
      rooted: 2,
    });
    vi.mocked(getDevicePage).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 200,
    });

    await renderPage();
    await waitFor(() => {
      expect(container?.textContent).toContain("1-10 条 / 共 12 条");
    });

    const rows = container!.querySelectorAll(
      ".machine-table-card .ant-table-tbody tr.ant-table-row",
    );
    expect(rows.length).toBe(10);
    expect(container!.textContent).toContain("直连");
    expect(container!.textContent).toContain("在线");
  });

  it("copies the address with a success toast and confirms deletion", async () => {
    vi.mocked(getEngineList).mockResolvedValue([engines[0]]);
    vi.mocked(getDeviceStats).mockResolvedValue({
      total: 0,
      online: 0,
      offline: 0,
      unauthorized: 0,
      permission_denied: 0,
      error: 0,
      rooted: 0,
    });
    vi.mocked(getDevicePage).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 200,
    });
    vi.mocked(deleteEngine).mockResolvedValue(null);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    await renderPage();
    await waitFor(() => {
      expect(container?.querySelector(".machine-address-copy")).not.toBeNull();
    });

    await act(async () => {
      container!.querySelector<HTMLElement>(".machine-address-copy")!.click();
    });
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("127.0.0.1:5037"));
    await waitFor(() => expect(document.body.textContent).toContain("复制成功"));

    const more = container!.querySelector<HTMLElement>(
      'button[aria-label="更多操作"]',
    );
    await act(async () => {
      more!.click();
    });
    await waitFor(() => {
      expect(document.body.textContent).toContain("删除机器");
    });
    const item = Array.from(
      document.querySelectorAll<HTMLElement>(".ant-dropdown-menu-item"),
    ).find((node) => node.textContent?.trim() === "删除机器");
    await act(async () => {
      item!.click();
    });
    await waitFor(() => {
      expect(document.body.textContent).toContain("是否删除该机器？");
    });
    const confirm = document.querySelector<HTMLButtonElement>(
      ".ant-modal-confirm-btns .ant-btn-primary",
    );
    await act(async () => {
      confirm!.click();
    });
    await waitFor(() => expect(deleteEngine).toHaveBeenCalledWith(1));
  });

  it("shows paged cards, delete menu and correct auth label in workbench shell", async () => {
    themeState.shell = "workbench";
    vi.mocked(getEngineList).mockResolvedValue(engines);
    vi.mocked(getDeviceStats).mockResolvedValue({
      total: 9,
      online: 7,
      offline: 2,
      unauthorized: 0,
      permission_denied: 0,
      error: 0,
      rooted: 0,
    });
    vi.mocked(getDevicePage).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 200,
    });

    await renderPage();
    await waitFor(() => {
      expect(container?.querySelectorAll(".wb-machine").length).toBe(10);
    });
    expect(container!.querySelector(".wb-machine-pagination")).not.toBeNull();
    expect(container!.textContent).toContain("1-10 条 / 共 12 条");
    expect(container!.textContent).toContain("设备总数（去重）");
    expect(container!.textContent).toContain("MDD agent 通道");
    expect(
      container!.querySelector('button[aria-label="更多操作"]'),
    ).not.toBeNull();
  });

  it("re-probes all machines from the workbench refresh button", async () => {
    themeState.shell = "workbench";
    vi.mocked(getEngineList).mockResolvedValue([engines[0]]);
    vi.mocked(getDeviceStats).mockResolvedValue({
      total: 0,
      online: 0,
      offline: 0,
      unauthorized: 0,
      permission_denied: 0,
      error: 0,
      rooted: 0,
    });
    vi.mocked(getDevicePage).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 200,
    });
    vi.mocked(refreshEngines).mockResolvedValue([
      { ...engines[0], device_count: 2 },
    ]);

    await renderPage();
    await waitFor(() => {
      expect(container?.textContent).toContain("重新探测");
    });
    const button = Array.from(
      container!.querySelectorAll<HTMLButtonElement>("button"),
    ).find((node) => node.textContent?.replace(/\s+/g, "") === "重新探测");
    await act(async () => {
      button!.click();
    });
    await waitFor(() => expect(refreshEngines).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(document.body.textContent).toContain("全部机器重新探测完成"),
    );
  });

  it("shows a local adb warning when the local machine is unreachable", async () => {
    vi.mocked(getEngineList).mockResolvedValue([
      makeEngine(1, {
        kind: "local",
        name: "本机",
        host: "127.0.0.1",
        port: 5037,
        status: "error",
        last_error: "Connection refused",
      }),
    ]);
    vi.mocked(getDeviceStats).mockResolvedValue({
      total: 0,
      online: 0,
      offline: 0,
      unauthorized: 0,
      permission_denied: 0,
      error: 0,
      rooted: 0,
    });
    vi.mocked(getDevicePage).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 200,
    });

    await renderPage();
    await waitFor(() => {
      expect(container?.textContent).toContain("本机 ADB server 不可达");
    });
    expect(container!.textContent).toContain("adb start-server");
  });

  it("shows a restore-local button when the local machine was deleted", async () => {
    vi.mocked(getEngineList).mockResolvedValue([engines[1]]);
    vi.mocked(getDeviceStats).mockResolvedValue({
      total: 0,
      online: 0,
      offline: 0,
      unauthorized: 0,
      permission_denied: 0,
      error: 0,
      rooted: 0,
    });
    vi.mocked(getDevicePage).mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      page_size: 200,
    });
    vi.mocked(restoreLocalEngine).mockResolvedValue(engines[0]);

    await renderPage();
    await waitFor(() => {
      expect(document.body.textContent).toContain("恢复本机");
    });
    const button = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find(
      (node) => node.textContent?.replace(/\s+/g, "") === "恢复本机",
    );
    await act(async () => {
      button!.click();
    });
    await waitFor(() => expect(restoreLocalEngine).toHaveBeenCalledTimes(1));
  });
});
