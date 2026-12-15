import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Alert,
  App,
  Badge,
  Button,
  Descriptions,
  Drawer,
  Dropdown,
  Empty,
  Input,
  Modal,
  Space,
  Table,
  Tooltip,
  Typography,
} from "antd";
import type { TableProps } from "antd";
import {
  AppstoreOutlined,
  ClusterOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  FileSearchOutlined,
  InfoCircleOutlined,
  MoreOutlined,
  ReloadOutlined,
  SafetyOutlined,
  SearchOutlined,
  WarningOutlined,
} from "@ant-design/icons";

import {
  batchRootDevices,
  connectDevice,
  disconnectDevice,
  getDeviceDetail,
  getDevicePage,
  getDeviceStats,
  getEngineList,
  tryRootDevice,
  unRootDevice,
  updateDeviceAlias,
} from "@/api";
import { extractErrorMessage } from "@/api/request";
import type { Device, DevicePage, DeviceStorage } from "@/api/types";
import {
  deviceStatusColor,
  deviceStatusLabel,
  deviceStatusLevel,
} from "@/api/status";
import { useEnvironmentCheck } from "@/hooks/useEnvironmentCheck";
import { useRefreshInterval } from "@/hooks/useRefreshInterval";
import {
  formatBytes,
  formatPercent,
  formatRelativeTime,
  formatServerTime,
} from "@/utils/format";
import { useFillHeight } from "@/hooks/useFillHeight";
import { RingGauge, UsageBar } from "@/components/RingGauge";
import { DeviceSourceCell } from "@/components/DeviceSource";
import { useAppTheme } from "@/theme/ThemeProvider";

/** How often the foreground polls the runtime state (requirement R3). */
export const POLL_INTERVAL_MS = 3000;

function storageOf(device: Device, path: string): DeviceStorage | null {
  return device.metrics?.storage?.find((item) => item.path === path) ?? null;
}

/** 使用率文本着色：<60% 正常、60~90% 告警、>=90% 危险。 */
function metricColor(percent: number): { color: string } {
  const color = percent >= 90 ? "#cf1322" : percent >= 60 ? "#d46b08" : "#389e0d";
  return { color };
}

function storagePercent(item: DeviceStorage | null): number | null {
  if (!item?.total_bytes) return null;
  const used = item.used_bytes ?? 0;
  return Math.max(0, Math.min(100, (used / item.total_bytes) * 100));
}

function DeviceDetail({ device }: { device: Device }) {
  const metrics = device.metrics;
  const data = storageOf(device, "/data");
  const sdcard = storageOf(device, "/sdcard");
  const freq = (khz: number | null | undefined) =>
    khz != null ? `${(khz / 1_000_000).toFixed(2)} GHz` : "-";
  const storageText = (item: DeviceStorage | null) => {
    if (!item) return "-";
    const percent = storagePercent(item);
    return `${formatBytes(item.used_bytes)} / ${formatBytes(item.total_bytes)}${
      percent != null ? `（${percent.toFixed(1)}%）` : ""
    }`;
  };

  return (
    <Descriptions
      bordered
      size="small"
      column={1}
      items={[
        {
          key: "status",
          label: "状态",
          children: (
            <Badge
              status={deviceStatusColor[device.status] ?? "default"}
              text={deviceStatusLabel[device.status] ?? device.status}
            />
          ),
        },
        { key: "serial", label: "序列号", children: device.serial },
        {
          key: "uid",
          label: "唯一标识 UID",
          children: <Typography.Text code>{device.uid}</Typography.Text>,
        },
        { key: "transport", label: "传输方式", children: device.transport_kind },
        {
          key: "engine",
          label: "所属机器 ID",
          children: device.engine_id ?? "-",
        },
        { key: "model", label: "型号", children: device.model ?? "-" },
        { key: "brand", label: "品牌", children: device.brand ?? "-" },
        { key: "product", label: "产品", children: device.product ?? "-" },
        { key: "device", label: "设备代号", children: device.device ?? "-" },
        {
          key: "android",
          label: "系统",
          children: device.android_version
            ? `Android ${device.android_version}${
                device.api_level ? ` (API ${device.api_level})` : ""
              }`
            : "-",
        },
        { key: "abi", label: "CPU 架构", children: device.cpu_abi ?? "-" },
        { key: "soc", label: "SoC", children: device.board_platform ?? "-" },
        {
          key: "cores",
          label: "CPU 核心",
          children: device.cpu_cores != null ? `${device.cpu_cores} 核` : "-",
        },
        {
          key: "current_freq",
          label: "CPU 当前频率",
          children: freq(metrics?.cpu_current_freq_khz),
        },
        {
          key: "max_freq",
          label: "CPU 最高频率",
          children: freq(device.cpu_max_freq_khz),
        },
        {
          key: "cpu",
          label: "CPU 使用率",
          children:
            metrics?.cpu_percent != null
              ? formatPercent(metrics.cpu_percent)
              : "-",
        },
        {
          key: "memory",
          label: "内存",
          children:
            metrics?.memory_total_bytes != null
              ? `${formatBytes(metrics.memory_used_bytes)} / ${formatBytes(
                  metrics.memory_total_bytes,
                )}（${formatPercent(metrics.memory_percent)}）`
              : "-",
        },
        {
          key: "storage_data",
          label: "数据分区 /data",
          children: storageText(data),
        },
        {
          key: "storage_sdcard",
          label: "内部存储 /sdcard",
          children: storageText(sdcard),
        },
        {
          key: "root",
          label: "Root",
          children: device.is_rooted ? "是" : "否",
        },
        {
          key: "last_seen",
          label: "最后在线",
          children: formatServerTime(device.last_seen),
        },
        {
          key: "updated",
          label: "更新时间",
          children: formatServerTime(device.updated_at),
        },
        {
          key: "error",
          label: "错误信息",
          children: device.last_error ?? "-",
        },
      ]}
    />
  );
}

export function DevicesPage() {
  const { ref, height } = useFillHeight<HTMLDivElement>();
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { theme } = useAppTheme();
  const isWorkbench = theme.shell === "workbench";
  const routeSearch = useSearch({ from: "/devices" });

  const [aliasTarget, setAliasTarget] = useState<Device | null>(null);
  const [aliasValue, setAliasValue] = useState("");
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [debouncedFilter, setDebouncedFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sortBy, setSortBy] = useState<"device" | "last_seen">();
  const [sortOrder, setSortOrder] = useState<"ascend" | "descend">();
  const [detailUid, setDetailUid] = useState<string | null>(null);

  // The first load re-syncs the machines so the user never has to press
  // "同步" to see a device. Every later poll uses the cheap query, which
  // already returns the cached CPU / memory samples.
  const hasSyncedRef = useRef(false);
  const lastFullSyncRef = useRef(0);

  // The refresh interval is a platform setting (defaults to 3s), shared with
  // the file picker and the file browser.
  const pollMs = useRefreshInterval(POLL_INTERVAL_MS / 1000);

  // 顶栏搜索会跳到这里并带上 ?keyword=：同步到过滤框，让用户看得见筛了什么。
  const routeKeyword = routeSearch.keyword ?? "";
  useEffect(() => {
    if (!routeKeyword) return;
    setFilter(routeKeyword);
    setPage(1);
  }, [routeKeyword]);

  const environmentQuery = useEnvironmentCheck();
  const adbIssue = environmentQuery.data?.checks.find(
    (item) => item.key === "adb" && !item.ok,
  );

  // Filtering happens on the server so it covers devices outside the
  // current page; debounce the input so typing does not spam the API.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedFilter(filter.trim()), 300);
    return () => clearTimeout(timer);
  }, [filter]);

  const sortParam: "asc" | "desc" | undefined =
    sortOrder === "ascend" ? "asc" : sortOrder === "descend" ? "desc" : undefined;

  const devicesQuery = useQuery({
    queryKey: [
      "devices",
      page,
      pageSize,
      debouncedFilter,
      sortBy,
      sortOrder,
    ],
    queryFn: () => {
      const now = Date.now();
      // Full discovery once, then the cheap poll. A periodic full sync (30s)
      // is still required: a device that was marked offline must be able to
      // come back without the user pressing 同步.
      const fullSync =
        !hasSyncedRef.current || now - lastFullSyncRef.current >= 30_000;
      if (fullSync) {
        hasSyncedRef.current = true;
        lastFullSyncRef.current = now;
      }
      return getDevicePage({
        page,
        pageSize,
        keyword: debouncedFilter,
        sortBy,
        sortOrder: sortParam,
        refresh: fullSync,
      });
    },
    refetchInterval: pollMs,
    placeholderData: keepPreviousData,
  });

  /** KPI 卡片的数据：只读库、不触发 adb，跟着列表一起刷新。 */
  const statsQuery = useQuery({
    queryKey: ["devices", "stats"],
    queryFn: getDeviceStats,
    refetchInterval: pollMs,
  });
  const stats = statsQuery.data;

  const enginesQuery = useQuery({
    queryKey: ["engines"],
    queryFn: getEngineList,
    refetchInterval: Math.max(pollMs, 15000),
  });
  const enginesById = new Map(
    (enginesQuery.data ?? []).map((engine) => [engine.id, engine]),
  );

  const deviceName = (device: Device) =>
    device.alias ?? device.model ?? device.serial;

  const devices = devicesQuery.data?.items ?? [];

  const detailQuery = useQuery({
    queryKey: ["device-detail", detailUid],
    queryFn: () => getDeviceDetail(detailUid!),
    enabled: Boolean(detailUid),
    refetchInterval: pollMs,
  });
  const detailDevice =
    detailQuery.data ?? devices.find((item) => item.uid === detailUid) ?? null;

  /** Why the CPU / memory gauge has no value: offline is not "sampling". */
  const metricPlaceholder = (record: Device) => {
    if (record.status !== "online") {
      return (
        <Typography.Text type="secondary">
          {deviceStatusLabel[record.status] ?? record.status}
        </Typography.Text>
      );
    }
    if (!record.metrics) {
      return <Typography.Text type="secondary">暂无数据</Typography.Text>;
    }
    return null;
  };

  const refreshMutation = useMutation({
    mutationFn: () =>
      getDevicePage({
        page,
        pageSize,
        keyword: debouncedFilter,
        sortBy,
        sortOrder: sortParam,
        refresh: true,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(
        ["devices", page, pageSize, debouncedFilter, sortBy, sortOrder],
        data,
      );
      message.success(`已同步，共 ${data.total} 台设备`);
    },
    onError: (error: Error) => message.error(error.message || "同步失败"),
  });

  const batchRootMutation = useMutation({
    mutationFn: (payload: { uids: string[]; enable: boolean }) =>
      batchRootDevices(payload.uids, payload.enable),
    onSuccess: (results) => {
      const failed = results.filter((item) => !item.ok);
      const succeeded = results.length - failed.length;
      const known = queryClient
        .getQueriesData<DevicePage>({ queryKey: ["devices"] })
        .flatMap(([, data]) => data?.items ?? []);
      const nameOf = (uid: string) => {
        const device = known.find((item) => item.uid === uid);
        return device ? deviceName(device) : uid;
      };

      if (failed.length > 0) {
        // Keep the failures selected so the user can retry them directly.
        setSelectedUids(failed.map((item) => item.uid));
        modal.error({
          title: `批量操作完成：${succeeded}/${results.length} 台设备成功`,
          width: 560,
          content: (
            <div style={{ maxHeight: 260, overflow: "auto" }}>
              {failed.map((item) => (
                <div key={item.uid} style={{ marginTop: 8 }}>
                  <Typography.Text strong>{nameOf(item.uid)}</Typography.Text>
                  <Typography.Text type="danger">：{item.message || "操作失败"}</Typography.Text>
                </div>
              ))}
            </div>
          ),
        });
      } else {
        message.success(`批量操作完成：${succeeded}/${results.length} 台设备成功`);
        setSelectedUids([]);
      }
      queryClient.invalidateQueries({ queryKey: ["devices"] });
    },
    onError: (error: Error) => message.error(error.message || "批量操作失败"),
  });

  const rootSwitchMutation = useMutation({
    mutationFn: (payload: { uid: string; enable: boolean }) =>
      payload.enable
        ? tryRootDevice(payload.uid)
        : unRootDevice(payload.uid),
    onSuccess: (updated) => {
      patchDevice(updated);
      message.success(
        updated.is_rooted
          ? "已以 root 模式重启 adbd"
          : "已恢复为普通用户模式",
      );
    },
    onError: (error: Error) => message.error(error.message || "操作失败"),
  });

  const aliasMutation = useMutation({
    mutationFn: (payload: { uid: string; alias: string }) =>
      updateDeviceAlias(payload.uid, payload.alias),
    onSuccess: (updated) => {
      patchDevice(updated);
      setAliasTarget(null);
      message.success("已保存");
    },
    onError: (error: Error) => message.error(error.message || "保存失败"),
  });

  const patchDevice = (updated: Device) => {
    // Paged queries and the legacy unpaged picker query share the same key
    // prefix, so update every matching cache instead of only one.
    queryClient.setQueriesData<DevicePage>({ queryKey: ["devices"] }, (old) => {
      if (!old || !Array.isArray(old.items)) return old;
      return {
        ...old,
        items: old.items.map((item) =>
          item.uid === updated.uid ? { ...item, ...updated } : item,
        ),
      };
    });
    queryClient.setQueriesData<Device[]>({ queryKey: ["devices"] }, (old) => {
      if (!Array.isArray(old)) return old;
      return old.map((item) =>
        item.uid === updated.uid ? { ...item, ...updated } : item,
      );
    });
    queryClient.setQueryData<Device>(["device-detail", updated.uid], (old) =>
      old ? { ...old, ...updated } : old,
    );
  };

  const connectMutation = useMutation({
    mutationFn: (uid: string) => connectDevice(uid),
    onSuccess: (updated) => {
      patchDevice(updated);
      message.success("连接成功");
    },
    onError: (error: Error) => message.error(error.message || "连接失败"),
  });

  const disconnectMutation = useMutation({
    mutationFn: (uid: string) => disconnectDevice(uid),
    onSuccess: (updated) => {
      patchDevice(updated);
      message.success("已断开");
    },
    onError: (error: Error) => message.error(error.message || "断开失败"),
  });

  const columns: TableProps<Device>["columns"] = [
    {
      title: "设备",
      key: "device",
      width: isWorkbench ? 210 : 192,
      sorter: true,
      sortOrder: sortBy === "device" ? sortOrder : null,
      render: (_, record) => {
        const openAlias = () => {
          setAliasTarget(record);
          setAliasValue(record.alias ?? record.model ?? record.serial);
        };
        return (
          <div className="device-name">
            <Space size={6}>
              {isWorkbench ? (
                <span className="wb-dev-ico" aria-hidden>
                  <ClusterOutlined />
                </span>
              ) : null}
              <Typography.Link onClick={openAlias}>
                <Typography.Text strong>{deviceName(record)}</Typography.Text>
              </Typography.Link>
              <Tooltip title="修改设备名称">
                <EditOutlined
                  onClick={openAlias}
                  style={{ cursor: "pointer", color: "#1668dc", fontSize: 12 }}
                />
              </Tooltip>
            </Space>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {record.serial}
            </Typography.Text>
          </div>
        );
      },
    },
    {
      title: "Root",
      dataIndex: "is_rooted",
      key: "is_rooted",
      width: isWorkbench ? 56 : 44,
      render: (value: boolean) =>
        isWorkbench && value ? (
          // 工作台：对照稿 .tag-root 警示色小胶囊
          <span className="wb-tag-root">root</span>
        ) : (
          <Typography.Text
            type={value ? undefined : "secondary"}
            style={value ? { color: "var(--warning)" } : undefined}
          >
            {value ? "是" : "否"}
          </Typography.Text>
        ),
    },
    {
      title: "来源",
      key: "source",
      width: isWorkbench ? 120 : 118,
      render: (_, record) => (
        <DeviceSourceCell
          device={record}
          engine={
            record.engine_id != null
              ? enginesById.get(record.engine_id)
              : undefined
          }
        />
      ),
    },
    {
      title: "唯一标识 UID",
      dataIndex: "uid",
      key: "uid",
      width: isWorkbench ? 112 : 114,
      render: (value: string) => (
        <Typography.Text
          type="secondary"
          style={{ fontSize: 11, fontFamily: "monospace" }}
        >
          {value}
        </Typography.Text>
      ),
    },
    {
      title: "状态",
      dataIndex: "status",
      key: "status",
      width: 78,
      render: (value: Device["status"]) =>
        isWorkbench ? (
          // 工作台：对照稿 .badge 语义色胶囊（带前置圆点）
          <span className={`wb-status is-${deviceStatusLevel[value] ?? "off"}`}>
            {deviceStatusLabel[value] ?? value}
          </span>
        ) : (
          <Badge
            status={deviceStatusColor[value] ?? "default"}
            text={deviceStatusLabel[value] ?? value}
          />
        ),
    },
    {
      title: "系统",
      key: "system",
      width: isWorkbench ? 128 : 150,
      render: (_, record) => {
        const version = record.android_version;
        const api = record.api_level;
        const abi = record.cpu_abi;
        const soc = record.board_platform;
        if (!version && !abi && !soc)
          return <Typography.Text type="secondary">-</Typography.Text>;
        return (
          <div className="device-name">
            <Typography.Text style={{ fontSize: 13 }}>
              Android {version ?? "?"}
              {api ? ` (API ${api})` : ""}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {[soc, abi].filter(Boolean).join(" · ") || "-"}
            </Typography.Text>
          </div>
        );
      },
    },
    {
      title: "CPU",
      key: "cpu",
      width: isWorkbench ? 148 : 92,
      render: (_, record) => {
        const cores = record.cpu_cores;
        const currentGhz =
          record.metrics?.cpu_current_freq_khz != null
            ? (record.metrics.cpu_current_freq_khz / 1_000_000).toFixed(2)
            : null;
        const maxGhz =
          record.cpu_max_freq_khz != null
            ? (record.cpu_max_freq_khz / 1_000_000).toFixed(2)
            : null;
        const frequency = [
          currentGhz ? `当前 ${currentGhz} GHz` : "",
          maxGhz ? `最高 ${maxGhz} GHz` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        const hardware = [
          cores != null ? `${cores} 核` : "",
          frequency,
        ]
          .filter(Boolean)
          .join(" · ");
        const placeholder = metricPlaceholder(record);
        const percent = record.metrics?.cpu_percent;
        if (isWorkbench) {
          // 工作台：环形仪表 + 硬件说明，和优化稿一致。
          // 说明只留「核数 · 当前频率」：把最高频率也塞进来会把这一列撑成三行。
          const shortHardware = [
            cores != null ? `${cores} 核` : "",
            currentGhz ? `${currentGhz} GHz` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <Space direction="vertical" size={2}>
              {placeholder ?? (
                <RingGauge
                  percent={percent}
                  label={
                    percent === null || percent === undefined
                      ? "采样中…"
                      : formatPercent(percent)
                  }
                  hint={shortHardware || undefined}
                />
              )}
            </Space>
          );
        }
        return (
          <Space direction="vertical" size={2}>
            {placeholder ??
              (percent === null || percent === undefined ? (
                <Typography.Text type="secondary">采样中…</Typography.Text>
              ) : (
                <Typography.Text strong style={{ fontSize: 14 }}>
                  使用率 <span style={metricColor(percent)}>{formatPercent(percent)}</span>
                </Typography.Text>
              ))}
            {hardware ? (
              <Typography.Text
                type="secondary"
                style={{ fontSize: 12 }}
              >
                {hardware}
              </Typography.Text>
            ) : null}
          </Space>
        );
      },
    },
    {
      title: "内存",
      key: "memory",
      width: isWorkbench ? 150 : 84,
      render: (_, record) => {
        const placeholder = metricPlaceholder(record);
        if (placeholder) return placeholder;
        if (
          record.metrics?.memory_percent === null ||
          record.metrics?.memory_percent === undefined
        ) {
          return <Typography.Text type="secondary">采样中…</Typography.Text>;
        }
        const percent = record.metrics.memory_percent;
        if (isWorkbench) {
          const used = formatBytes(record.metrics?.memory_used_bytes);
          const total = formatBytes(record.metrics?.memory_total_bytes);
          return (
            <Space direction="vertical" size={2}>
              <RingGauge
                percent={percent}
                label={formatPercent(percent)}
                hint={used !== "-" && total !== "-" ? `${used} / ${total}` : undefined}
              />
            </Space>
          );
        }
        return (
          <Space direction="vertical" size={2}>
            <Typography.Text strong style={{ fontSize: 14 }}>
              使用率 <span style={metricColor(percent)}>{formatPercent(percent)}</span>
            </Typography.Text>
            <Typography.Text style={{ fontSize: 12, lineHeight: 1.3 }}>
              {formatBytes(record.metrics?.memory_used_bytes)}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 11, lineHeight: 1.3 }}>
              共 {formatBytes(record.metrics?.memory_total_bytes)}
            </Typography.Text>
          </Space>
        );
      },
    },
    {
      title: "存储",
      key: "storage",
      width: isWorkbench ? 160 : 148,
      render: (_, record) => {
        const placeholder = metricPlaceholder(record);
        if (placeholder) return placeholder;
        const data = storageOf(record, "/data");
        const sdcard = storageOf(record, "/sdcard");
        if (!data && !sdcard) {
          return <Typography.Text type="secondary">暂无数据</Typography.Text>;
        }
        const row = (label: string, item: DeviceStorage | null) => {
          const percent = storagePercent(item);
          if (isWorkbench) {
            // 工作台：细条 + 百分比（优化稿的 bar-line）。
            return (
              <UsageBar
                percent={percent}
                label={label}
                hint={
                  item
                    ? `已用 ${formatBytes(item.used_bytes)} / 共 ${formatBytes(item.total_bytes)}`
                    : "暂无数据"
                }
              />
            );
          }
          const detail = item
            ? `已用 ${formatBytes(item.used_bytes)} · 共 ${formatBytes(item.total_bytes)}`
            : "暂无数据";
          return (
            <Tooltip
              title={
                item
                  ? `已用 ${formatBytes(item.used_bytes)} / 共 ${formatBytes(item.total_bytes)}，剩余 ${formatBytes(item.available_bytes)}`
                  : `${label} 暂无数据`
              }
            >
              <div style={{ width: 140, lineHeight: 1.5 }}>
                <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                  {label}
                </Typography.Text>
                <Typography.Text style={{ fontSize: 11, marginLeft: 6 }}>
                  {percent != null ? (
                    <span style={metricColor(percent)}>{percent.toFixed(0)}%</span>
                  ) : (
                    "-"
                  )}
                </Typography.Text>
                <Typography.Text
                  type="secondary"
                  style={{ fontSize: 11, display: "block" }}
                >
                  {detail}
                </Typography.Text>
              </div>
            </Tooltip>
          );
        };
        return (
          <Space direction="vertical" size={2}>
            {row("数据 /data", data)}
            {row("存储 /sdcard", sdcard)}
          </Space>
        );
      },
    },
    {
      title: "最后在线",
      dataIndex: "last_seen",
      key: "last_seen",
      width: isWorkbench ? 134 : 116,
      sorter: true,
      sortOrder: sortBy === "last_seen" ? sortOrder : null,
      render: (value: string | null, record) => {
        // 非在线的设备不再被探测（省 adb 调用），所以这个时间是历史值，
        // 要标出来，否则看起来像刚刚才发生。
        const stale = record.status !== "online";
        return (
          <Space direction="vertical" size={0}>
            <Typography.Text style={{ fontSize: 12 }}>
              {formatRelativeTime(value)}
              {stale ? (
                <Tooltip title="这台设备当前不在线，这个时间是最后一次探测到它的时间">
                  <ExclamationCircleOutlined
                    style={{ color: "#d97706", marginLeft: 6 }}
                  />
                </Tooltip>
              ) : null}
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 11 }}>
              {formatServerTime(value)}
            </Typography.Text>
          </Space>
        );
      },
    },
    {
      title: "操作",
      key: "actions",
      width: 130,
      render: (_, record) => {
        const rootPending =
          rootSwitchMutation.isPending &&
          rootSwitchMutation.variables?.uid === record.uid;
        const connectPending =
          connectMutation.isPending &&
          connectMutation.variables === record.uid;
        const disconnectPending =
          disconnectMutation.isPending &&
          disconnectMutation.variables === record.uid;
        const online = record.status === "online";
        const menuItems = [
          { key: "detail", icon: <InfoCircleOutlined />, label: "查看详情" },
          {
            key: "root",
            icon: <SafetyOutlined />,
            label: record.is_rooted ? "取消 root" : "尝试 root",
            // 离线不可切 root；本行操作进行中禁用，避免重复提交
            disabled: !online || rootPending,
          },
          ...(record.is_network_device
            ? [
                { key: "connect", label: "连接", disabled: connectPending },
                {
                  key: "disconnect",
                  label: "断开",
                  danger: true,
                  disabled: disconnectPending,
                },
              ]
            : []),
        ];
        return (
          <Space size={4}>
            <Tooltip title="浏览该设备的文件目录">
              <Button
                type="link"
                size="small"
                icon={<FileSearchOutlined />}
                disabled={!online}
                onClick={() =>
                  navigate({ to: "/devices/$uid/files", params: { uid: record.uid } })
                }
              >
                浏览文件
              </Button>
            </Tooltip>
            <Dropdown
              menu={{
                items: menuItems,
                onClick: ({ key }) => {
                  if (key === "detail") setDetailUid(record.uid);
                  if (key === "root")
                    rootSwitchMutation.mutate({
                      uid: record.uid,
                      enable: !record.is_rooted,
                    });
                  if (key === "connect") connectMutation.mutate(record.uid);
                  if (key === "disconnect")
                    disconnectMutation.mutate(record.uid);
                },
              }}
            >
              <Tooltip title="更多操作">
                <Button size="small" type="text" icon={<MoreOutlined />} />
              </Tooltip>
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  const handleTableChange: TableProps<Device>["onChange"] = (
    paginationConfig,
    _filters,
    sorter,
    extra,
  ) => {
    if (extra.action === "sort") {
      const single = Array.isArray(sorter) ? sorter[0] : sorter;
      const key = single?.columnKey;
      const order = single?.order ?? undefined;
      if (order && (key === "device" || key === "last_seen")) {
        setSortBy(key);
        setSortOrder(order);
      } else {
        setSortBy(undefined);
        setSortOrder(undefined);
      }
      setPage(1);
      return;
    }
    if (extra.action === "paginate") {
      const nextPageSize = paginationConfig.pageSize ?? pageSize;
      if (nextPageSize !== pageSize) {
        setPageSize(nextPageSize);
        setPage(1);
        return;
      }
      setPage(paginationConfig.current ?? 1);
    }
  };

  const filterInput = (
    <Input
      allowClear
      prefix={<SearchOutlined />}
      placeholder="按名称 / 型号 / 序列号 / UID 过滤"
      style={{ width: 280 }}
      value={filter}
      onChange={(event) => {
        setFilter(event.target.value);
        // The result set changes, so start over from the first page.
        setPage(1);
        // Do not keep operating on rows the user can no longer see.
        setSelectedUids([]);
      }}
    />
  );

  /** 工作台外壳的页头 + KPI 卡片；经典外壳保持原来的紧凑工具条。 */
  const workbenchHeader = (
    <>
      <div className="wb-pagehead">
        <div className="wb-titles">
          <div className="wb-title">设备资源</div>
          <div className="wb-sub">
            {stats
              ? `共 ${stats.total} 台 · 在线 ${stats.online} 台 · 每 ${Math.round(pollMs / 1000)} 秒刷新运行状态`
              : `每 ${Math.round(pollMs / 1000)} 秒刷新运行状态`}
          </div>
        </div>
        <div className="wb-head-actions">
          {filterInput}
          <Tooltip title="重新读取当前列表的 CPU / 内存样本">
            <Button
              icon={<ReloadOutlined />}
              loading={devicesQuery.isFetching}
              onClick={() => void devicesQuery.refetch()}
            >
              刷新指标
            </Button>
          </Tooltip>
          <Tooltip title="从本机与远程机器重新同步设备清单">
            <Button
              type="primary"
              icon={<ReloadOutlined />}
              loading={refreshMutation.isPending}
              onClick={() => refreshMutation.mutate()}
            >
              同步设备
            </Button>
          </Tooltip>
        </div>
      </div>
      <div className="wb-stats">
        <div className="wb-stat is-ok">
          <div className="wb-stat-head">
            <span className="wb-stat-ico">
              <ClusterOutlined />
            </span>
            在线设备
          </div>
          <div className="wb-stat-val">
            {stats?.online ?? 0}
            <small>/ {stats?.total ?? 0} 台</small>
          </div>
        </div>
        <div className="wb-stat">
          <div className="wb-stat-head">
            <span className="wb-stat-ico">
              <AppstoreOutlined />
            </span>
            设备总数
          </div>
          <div className="wb-stat-val">
            {stats?.total ?? 0}
            <small>台</small>
          </div>
        </div>
        <div className="wb-stat is-danger">
          <div className="wb-stat-head">
            <span className="wb-stat-ico">
              <WarningOutlined />
            </span>
            异常 / 权限拒绝
          </div>
          <div className="wb-stat-val">
            {(stats?.error ?? 0) + (stats?.permission_denied ?? 0)}
            <small>台</small>
          </div>
        </div>
        <div className="wb-stat is-warn">
          <div className="wb-stat-head">
            <span className="wb-stat-ico">
              <SafetyOutlined />
            </span>
            未授权
          </div>
          <div className="wb-stat-val">
            {stats?.unauthorized ?? 0}
            <small>台</small>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="page-fill">
      {isWorkbench ? workbenchHeader : null}
      {isWorkbench ? null : (
        <Space
          wrap
          style={{ width: "100%", justifyContent: "space-between", marginBottom: 12 }}
        >
          <Space wrap>
            <Typography.Text strong>设备资源管理</Typography.Text>
            <Typography.Text type="secondary">
              每 {Math.round(pollMs / 1000)} 秒刷新一次运行状态
            </Typography.Text>
          </Space>
          <Space>
            {filterInput}
            <Tooltip title="从本机与远程机器重新同步设备清单">
              <Button
                icon={<ReloadOutlined />}
                loading={refreshMutation.isPending}
                onClick={() => refreshMutation.mutate()}
              >
                同步
              </Button>
            </Tooltip>
          </Space>
        </Space>
      )}

      {devicesQuery.isError ? (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          message="设备列表加载失败"
          description={extractErrorMessage(devicesQuery.error)}
          action={
            <Button size="small" onClick={() => devicesQuery.refetch()}>
              重试
            </Button>
          }
        />
      ) : null}

      {adbIssue && (devicesQuery.data?.total ?? 0) === 0 ? (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message="本机 adb 不可用，暂无设备可发现"
          description={adbIssue.message}
          action={
            <Button size="small" onClick={() => navigate({ to: "/settings" })}>
              环境自检
            </Button>
          }
        />
      ) : null}

      {selectedUids.length > 0 ? (
        <div className="wb-batchbar">
          <span className="wb-batch-count">已选 {selectedUids.length} 台</span>
          <Button
            icon={<SafetyOutlined />}
            loading={batchRootMutation.isPending}
            onClick={() =>
              batchRootMutation.mutate({ uids: selectedUids, enable: true })
            }
          >
            批量尝试 root
          </Button>
          <Button
            loading={batchRootMutation.isPending}
            onClick={() =>
              batchRootMutation.mutate({ uids: selectedUids, enable: false })
            }
          >
            批量取消 root
          </Button>
          <Button type="text" onClick={() => setSelectedUids([])}>
            取消选择
          </Button>
        </div>
      ) : null}

      <div ref={ref} className="table-fill">
        <Table
          className="devices-table"
          rowKey="uid"
          size="small"
          dataSource={devices}
          columns={columns}
          loading={devicesQuery.isPending}
          onChange={handleTableChange}
          sticky
          scroll={{ x: "max-content", y: height }}
          pagination={{
            current: page,
            pageSize,
            total: devicesQuery.data?.total ?? 0,
            showSizeChanger: true,
            hideOnSinglePage: true,
            pageSizeOptions: [10, 20, 50, 100],
            showTotal: (total, range) =>
              range[0] === range[1]
                ? `第 ${range[0]} 台 / 共 ${total} 台`
                : `${range[0]}-${range[1]} / 共 ${total} 台`,
          }}
          rowSelection={{
            selectedRowKeys: selectedUids,
            preserveSelectedRowKeys: true,
            onChange: (keys) => setSelectedUids(keys.map(String)),
          }}
          locale={{
            emptyText: (
              <Empty
                description={
                  filter.trim()
                    ? "没有匹配的设备"
                    : "暂无设备，点击「同步」扫描本机与远程机器"
                }
              />
            ),
          }}
        />
      </div>

      <Drawer
        title={detailDevice ? deviceName(detailDevice) : "设备详情"}
        placement="right"
        width={560}
        open={Boolean(detailUid)}
        onClose={() => setDetailUid(null)}
        destroyOnHidden
      >
        {detailDevice ? (
          <DeviceDetail device={detailDevice} />
        ) : (
          <Empty description="暂无设备详情" />
        )}
      </Drawer>

      <Modal
        title="设备名称"
        open={Boolean(aliasTarget)}
        onCancel={() => setAliasTarget(null)}
        onOk={() =>
          aliasMutation.mutate({
            uid: aliasTarget?.uid ?? "",
            alias: aliasValue.trim(),
          })
        }
        confirmLoading={aliasMutation.isPending}
        okText="保存"
        cancelText="取消"
      >
        <Input
          placeholder="给设备起个名字"
          value={aliasValue}
          onChange={(event) => setAliasValue(event.target.value)}
          onPressEnter={() =>
            aliasMutation.mutate({
              uid: aliasTarget?.uid ?? "",
              alias: aliasValue.trim(),
            })
          }
        />
      </Modal>
    </div>
  );
}
