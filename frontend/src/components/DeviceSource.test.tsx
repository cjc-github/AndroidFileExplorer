import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

import type { Device, Engine } from "@/api/types";
import { DeviceSourceCell } from "./DeviceSource";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    true;
});

afterAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
    false;
});

const device = {
  uid: "u1",
  serial: "emulator-5554",
  engine_id: 8,
  transport_kind: "ssh",
} as Device;

const engine = {
  id: 8,
  name: "SSH 直连 130",
  host: "192.168.114.130",
  port: 22,
  kind: "ssh",
} as Engine;

describe("DeviceSourceCell", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("shows the owning machine name", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(
        <DeviceSourceCell device={device} engine={engine} />,
      );
    });
    expect(container.textContent).toBe("SSH 直连 130");
  });

  it("falls back to the transport kind label before engines load", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<DeviceSourceCell device={device} />);
    });
    expect(container.textContent).toBe("SSH");
  });
});
