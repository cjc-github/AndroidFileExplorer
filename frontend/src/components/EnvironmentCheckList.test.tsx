import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App } from "antd";

import type { EnvironmentCheckItem } from "@/api/types";
import { EnvironmentCheckList } from "./EnvironmentCheckList";

vi.mock("@/utils/clipboard", () => ({
  copyTextToClipboard: vi.fn(),
}));

import { copyTextToClipboard } from "@/utils/clipboard";

const checks: EnvironmentCheckItem[] = [
  {
    key: "python",
    label: "Python 运行时",
    ok: true,
    required: true,
    message: "Python 3.10.4",
    fix: null,
  },
  {
    key: "adb",
    label: "本机 adb",
    ok: false,
    required: false,
    message: "adb server 不可达: connection refused",
    fix: "启动 adb server 或检查 ADB_SERVER_HOST / ADB_SERVER_PORT",
  },
];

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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

describe("EnvironmentCheckList", () => {
  it("renders a summary and per-item styles for ok / warn states", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <App>
          <EnvironmentCheckList checks={checks} />
        </App>,
      );
    });

    expect(container!.querySelector(".env-check-summary.is-warn")).not.toBeNull();
    expect(container!.querySelector(".env-check-item.is-ok")).not.toBeNull();
    expect(container!.querySelector(".env-check-item.is-warn")).not.toBeNull();
    expect(container!.textContent).toContain("核心能力就绪，有可选项待完善");
    expect(container!.textContent).toContain("1 / 2 项正常");
    expect(container!.textContent).toContain("启动 adb server");
    // 正常项不带修复命令块
    expect(container!.querySelectorAll(".env-check-fix").length).toBe(1);
  });

  it("copies the fix command via the dedicated button", async () => {
    vi.mocked(copyTextToClipboard).mockResolvedValue(true);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <App>
          <EnvironmentCheckList checks={checks} />
        </App>,
      );
    });

    const copyButton = container!.querySelector<HTMLButtonElement>(".env-check-fix-copy")!;
    expect(copyButton).not.toBeNull();
    await act(async () => {
      copyButton.click();
    });
    await waitFor(() =>
      expect(copyTextToClipboard).toHaveBeenCalledWith(
        "启动 adb server 或检查 ADB_SERVER_HOST / ADB_SERVER_PORT",
      ),
    );
  });

  it("shows an error summary when a required check fails", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const failing: EnvironmentCheckItem[] = [
      { key: "py", label: "Python", ok: false, required: true, message: "缺失", fix: "安装 Python" },
    ];
    await act(async () => {
      root?.render(
        <App>
          <EnvironmentCheckList checks={failing} />
        </App>,
      );
    });
    expect(container!.querySelector(".env-check-summary.is-error")).not.toBeNull();
    expect(container!.querySelector(".env-check-item.is-error")).not.toBeNull();
    expect(container!.textContent).toContain("有 1 项必需能力缺失");
    expect(container!.textContent).toContain("缺失");
  });
});
