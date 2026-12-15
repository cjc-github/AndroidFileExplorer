import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { getDevicePage, getEngineList } from "@/api";
import type { Device, Engine } from "@/api/types";
import { FileBrowserPickerPage } from "./FileBrowserPickerPage";

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock("@/api", () => ({
  getDevicePage: vi.fn(),
  getEngineList: vi.fn(),
}));

vi.mock("@/hooks/useRefreshInterval", () => ({
  useRefreshInterval: () => 3000,
}));

vi.mock("@/hooks/useFillHeight", () => ({
  useFillHeight: () => ({ ref: () => {}, height: 480 }),
}));

const device: Device = {
  uid: "0bc030e31f2bb318",
  serial: "emulator-5554",
  engine_id: 8,
  transport_kind: "ssh",
  alias: null,
  model: "sdk_gphone64_x86_64",
  brand: "google",
  cpu_abi: null,
  cpu_cores: null,
  cpu_max_freq_khz: null,
  board_platform: null,
  android_version: null,
  api_level: null,
  product: null,
  device: null,
  platform: "android",
  status: "online",
  is_rooted: false,
  is_network_device: false,
  last_error: null,
  last_seen: "2026-12-15T06:00:00",
  created_at: "2026-12-15T06:00:00",
  updated_at: "2026-12-15T06:00:00",
  metrics: null,
};

const engine = {
  id: 8,
  name: "SSH 直连 130",
  host: "192.168.114.130",
  port: 22,
  kind: "ssh",
  ssh_username: "test",
  ssh_port: 22,
  has_ssh_password: false,
  adb_path: null,
  status: "connected",
  last_error: null,
  last_seen: "2026-12-15T06:00:00",
  created_at: "2026-12-15T06:00:00",
  updated_at: "2026-12-15T06:00:00",
  device_count: 1,
} as Engine;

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

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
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
  await act(async () => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("FileBrowserPickerPage", () => {
  it("shows the source column, borderless status and browse link", async () => {
    vi.mocked(getDevicePage).mockResolvedValue({
      items: [device],
      total: 1,
      page: 1,
      page_size: 20,
    });
    vi.mocked(getEngineList).mockResolvedValue([engine]);

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await act(async () => {
      root?.render(
        <QueryClientProvider client={client}>
          <FileBrowserPickerPage />
        </QueryClientProvider>,
      );
    });

    await waitFor(() => {
      expect(container?.textContent).toContain("SSH 直连 130");
    });
    const headers = Array.from(
      container!.querySelectorAll(".ant-table-thead th"),
    ).map((node) => node.textContent?.trim());
    expect(headers).toContain("来源");
    expect(container!.querySelector(".ant-badge-status-dot")).not.toBeNull();

    const browse = Array.from(
      container!.querySelectorAll<HTMLButtonElement>("button"),
    ).find((node) => node.textContent?.replace(/\s+/g, "") === "浏览文件");
    expect(browse?.className).toContain("link");
  });
});
