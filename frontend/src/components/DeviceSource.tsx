import { Tooltip, Typography } from "antd";

import type { Device, Engine } from "@/api/types";

const SOURCE_KIND_LABEL: Record<string, string> = {
  local: "直连",
  remote: "中间服务",
  ssh: "SSH",
};

export function DeviceSourceCell({
  device,
  engine,
}: {
  device: Device;
  engine?: Engine;
}) {
  const kind = engine?.kind ?? device.transport_kind;
  const kindLabel =
    SOURCE_KIND_LABEL[kind] ?? (kind || device.transport_kind || "-");
  if (!engine) {
    return (
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        {kindLabel}
      </Typography.Text>
    );
  }
  return (
    <Tooltip title={`${kindLabel} · ${engine.host}:${engine.port}`}>
      <Typography.Text style={{ fontSize: 12 }}>
        {engine.name || engine.host}
      </Typography.Text>
    </Tooltip>
  );
}
