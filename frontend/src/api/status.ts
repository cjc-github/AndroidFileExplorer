import type { BadgeProps } from "antd";

import type { DeviceStatus } from "./types";

export const deviceStatusLabel: Record<DeviceStatus, string> = {
  online: "在线",
  offline: "离线",
  unauthorized: "未授权",
  permission_denied: "权限不足",
  error: "异常",
};

export const deviceStatusColor: Record<DeviceStatus, BadgeProps["status"]> = {
  online: "success",
  offline: "default",
  unauthorized: "warning",
  permission_denied: "warning",
  error: "error",
};

/** 工作台 .wb-status 胶囊用的语义档位（与双主题对照稿的 .badge.ok/.warn/.fail/.off 对齐）。 */
export const deviceStatusLevel: Record<DeviceStatus, "ok" | "warn" | "danger" | "off"> = {
  online: "ok",
  offline: "off",
  unauthorized: "warn",
  permission_denied: "warn",
  error: "danger",
};
