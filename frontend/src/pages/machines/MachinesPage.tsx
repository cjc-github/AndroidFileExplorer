import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Badge,
  Button,
  Dropdown,
  Empty,
  Form,
  Input,
  InputNumber,
  Radio,
  Modal,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { TableProps } from "antd";
import {
  ApiOutlined,
  CloudServerOutlined,
  ClusterOutlined,
  DeleteOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  FileSearchOutlined,
  MinusOutlined,
  MoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SafetyOutlined,
  SyncOutlined,
  WarningOutlined,
} from "@ant-design/icons";

import {
  adbConnectDevice,
  connectDevice,
  createEngine,
  deleteEngine,
  disconnectDevice,
  getDevicePage,
  getEngineList,
  testEngine,
  tryRootDevice,
  unRootDevice,
  updateDeviceAlias,
  updateEngine,
} from "@/api";
import { extractErrorMessage } from "@/api/request";
import { deviceStatusColor, deviceStatusLabel } from "@/api/status";
import type { Device, Engine } from "@/api/types";
import {
  formatRelativeTime,
  formatServerTime,
} from "@/utils/format";
import { useFillHeight } from "@/hooks/useFillHeight";
import { useAppTheme } from "@/theme/ThemeProvider";

const KIND_META: Record<
  string,
  { label: string; color: string | undefined; hint: string }
> = {
  local: { label: "本机 adb", color: undefined, hint: "本机 adb server" },
  remote: { label: "agent", color: "blue", hint: "MDD agent 通道" },
  ssh: { label: "SSH 直连", color: "purple", hint: "SSH 直连（零部署）" },
};

const engineStatusLabel: Record<string, string> = {
  connected: "已连接",
  disconnected: "未连接",
  error: "异常",
  unknown: "未探测",
};

const engineStatusColor: Record<string, string> = {
  connected: "success",
  disconnected: "default",
  error: "error",
  unknown: "warning",
};

/**
 * 表格的 scroll.x 用 "max-content" 时，宽度会被内容反向撑开：机器行展开后，
 * 里面那张设备表的固有宽度会把主表推到比卡片更宽，右侧「操作」列被裁掉，
 * 而全局又隐藏了滚动条，于是看起来界面一直往右伸出去。
 *
 * 按各列固定宽度求和给出最小宽度：rc-table 收到数字后改用固定布局，
 * 宽屏时铺满卡片、窄屏时在表格内部横向滚动，内容不再影响表的宽度。
 */
function columnsMinWidth(
  columns: readonly { width?: string | number }[],
  extra = 0,
): number {
  return columns.reduce(
    (sum, column) =>
      sum + (typeof column.width === "number" ? column.width : 0),
    extra,
  );
}

/** Devices attributed to one machine, shown inside an expanded machine row. */
function MachineDevicesPanel({ engine }: { engine: Engine }) {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [aliasTarget, setAliasTarget] = useState<Device | null>(null);
  const [aliasValue, setAliasValue] = useState("");
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectForm] = Form.useForm();
  const syncStartedRef = useRef(false);
  const [syncing, setSyncing] = useState(false);

  // 首屏只读注册表里的既有结果：面板一展开就有内容。
  const devicesQuery = useQuery({
    queryKey: ["devices", "engine", engine.id],
    queryFn: () =>
      getDevicePage({ page: 1, pageSize: 200, engineId: engine.id }),
    refetchInterval: 5000,
  });

  // 发现这台机器的设备放到后台：旧实现让首屏请求带上 refresh=true，面板要等
  // 探测结束才有内容（失联的机器一次就要几秒），所以点开一行会转很久。
  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      const page = await getDevicePage({
        page: 1,
        pageSize: 200,
        engineId: engine.id,
        refresh: true,
      });
      queryClient.setQueryData(["devices", "engine", engine.id], page);
      void queryClient.invalidateQueries({ queryKey: ["engines"] });
    } catch {
      // 探测失败的结果已经写回机器行的状态列，这里不重复打扰用户。
    } finally {
      setSyncing(false);
    }
  }, [engine.id, queryClient]);

  useEffect(() => {
    if (syncStartedRef.current) return;
    syncStartedRef.current = true;
    void runSync();
  }, [runSync]);

  const devices = devicesQuery.data?.items ?? [];
  const total = devicesQuery.data?.total ?? 0;

  const invalidateDevices = () =>
    queryClient.invalidateQueries({ queryKey: ["devices"] });

  const aliasMutation = useMutation({
    mutationFn: (payload: { uid: string; alias: string }) =>
      updateDeviceAlias(payload.uid, payload.alias),
    onSuccess: () => {
      setAliasTarget(null);
      void invalidateDevices();
      message.success("设备名称已保存");
    },
    onError: (error: Error) => message.error(error.message || "保存失败"),
  });

  const rootMutation = useMutation({
    mutationFn: (payload: { uid: string; enable: boolean }) =>
      payload.enable
        ? tryRootDevice(payload.uid)
        : unRootDevice(payload.uid),
    onSuccess: (updated) => {
      void invalidateDevices();
      message.success(
        updated.is_rooted
          ? "已以 root 模式重启 adbd"
          : "已恢复为普通用户模式",
      );
    },
    onError: (error: Error) => message.error(error.message || "操作失败"),
  });

  const connectMutation = useMutation({
    mutationFn: (uid: string) => connectDevice(uid),
    onSuccess: () => {
      void invalidateDevices();
      message.success("连接成功");
    },
    onError: (error: Error) => message.error(error.message || "连接失败"),
  });

  const disconnectMutation = useMutation({
    mutationFn: (uid: string) => disconnectDevice(uid),
    onSuccess: () => {
      void invalidateDevices();
      message.success("已断开");
    },
    onError: (error: Error) => message.error(error.message || "断开失败"),
  });

  const adbConnectMutation = useMutation({
    mutationFn: (payload: { ip: string; port: number }) =>
      adbConnectDevice(engine.id, payload),
    onSuccess: (result) => {
      setConnectOpen(false);
      connectForm.resetFields();
      // The new device lands in the registry after the server-side sync, so
      // an immediate refetch shows it without waiting for the poll cycle.
      void invalidateDevices();
      message.success(`已连接 ${result.serial}`);
    },
    onError: (error: Error) => message.error(error.message || "连接失败"),
  });

  const openAlias = (device: Device) => {
    setAliasTarget(device);
    setAliasValue(device.alias ?? device.model ?? device.serial);
  };

  const deviceName = (device: Device) =>
    device.alias ?? device.model ?? device.serial;

  const columns: TableProps<Device>["columns"] = [
    {
      title: "设备",
      key: "device",
      width: 220,
      render: (_, record) => (
        <div className="device-name">
          <Space size={6}>
            <Typography.Link onClick={() => openAlias(record)}>
              <Typography.Text strong>{deviceName(record)}</Typography.Text>
            </Typography.Link>
            <Tooltip title="修改设备名称">
              <EditOutlined
                onClick={() => openAlias(record)}
                style={{ cursor: "pointer", color: "#1668dc", fontSize: 12 }}
              />
            </Tooltip>
            {record.is_rooted ? <Tag color="gold">root</Tag> : null}
          </Space>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {record.serial}
            {record.brand ? ` · ${record.brand}` : ""}
          </Typography.Text>
        </div>
      ),
    },
    {
      title: "状态",
      dataIndex: "status",
      key: "status",
      width: 90,
      render: (value: Device["status"]) => (
        <Tag color={deviceStatusColor[value] ?? "default"}>
          {deviceStatusLabel[value] ?? value}
        </Tag>
      ),
    },
    {
      title: "系统",
      key: "system",
      width: 150,
      render: (_, record) => (
        <Typography.Text style={{ fontSize: 12 }}>
          {record.android_version
            ? `Android ${record.android_version}${
                record.api_level ? ` (API ${record.api_level})` : ""
              }`
            : "-"}
        </Typography.Text>
      ),
    },
    {
      title: "最后在线",
      dataIndex: "last_seen",
      key: "last_seen",
      width: 160,
      render: (value: string | null) => formatServerTime(value),
    },
    {
      title: "操作",
      key: "actions",
      width: 200,
      render: (_, record) => {
        const online = record.status === "online";
        const rootPending =
          rootMutation.isPending && rootMutation.variables?.uid === record.uid;
        const connectPending =
          connectMutation.isPending && connectMutation.variables === record.uid;
        const disconnectPending =
          disconnectMutation.isPending &&
          disconnectMutation.variables === record.uid;
        const menuItems = [
          { key: "rename", icon: <EditOutlined />, label: "修改名称" },
          {
            key: "root",
            icon: <SafetyOutlined />,
            label: record.is_rooted ? "取消 root" : "尝试 root",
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
                type="primary"
                ghost
                size="small"
                icon={<FileSearchOutlined />}
                disabled={!online}
                onClick={() =>
                  navigate({
                    to: "/devices/$uid/files",
                    params: { uid: record.uid },
                  })
                }
              >
                浏览文件
              </Button>
            </Tooltip>
            <Dropdown
              menu={{
                items: menuItems,
                onClick: ({ key }) => {
                  if (key === "rename") openAlias(record);
                  if (key === "root")
                    rootMutation.mutate({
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
                <Button size="small" icon={<MoreOutlined />} />
              </Tooltip>
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  return (
    <div className="machine-devices">
      <div className="machine-devices-head">
        <div className="machine-devices-title">
          <span className="machine-devices-icon">
            <ClusterOutlined />
          </span>
          <div>
            <Typography.Text strong>该机器上的设备</Typography.Text>
            <div className="machine-devices-sub">
              名称、root 与连接状态可直接在这里调整
            </div>
          </div>
          <Tag color={total > 0 ? "blue" : undefined}>{total} 台</Tag>
          {syncing ? (
            <Tag icon={<SyncOutlined spin />} color="processing">
              同步中
            </Tag>
          ) : null}
          {total > devices.length ? (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              仅显示前 {devices.length} 台
            </Typography.Text>
          ) : null}
        </div>
        <Space size={8}>
          <Button
            size="small"
            icon={<PlusOutlined />}
            onClick={() => {
              connectForm.resetFields();
              setConnectOpen(true);
            }}
          >
            连接新设备
          </Button>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={syncing}
            onClick={() => void runSync()}
          >
            刷新
          </Button>
        </Space>
      </div>

      {devicesQuery.isError ? (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 8 }}
          message="设备列表加载失败"
          description={extractErrorMessage(devicesQuery.error)}
          action={
            <Button size="small" onClick={() => devicesQuery.refetch()}>
              重试
            </Button>
          }
        />
      ) : null}

      <Table
        rowKey="uid"
        size="small"
        dataSource={devices}
        columns={columns}
        loading={devicesQuery.isPending}
        pagination={false}
        scroll={{ x: columnsMinWidth(columns ?? []) }}
        locale={{
          emptyText: (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="该机器暂未发现设备，可回到机器行点「测试连接」后重试"
            />
          ),
        }}
      />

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

      <Modal
        title="连接网络设备"
        open={connectOpen}
        onCancel={() => setConnectOpen(false)}
        onOk={() =>
          connectForm.validateFields().then((values) => {
            adbConnectMutation.mutate({
              ip: values.ip.trim(),
              port: values.port,
            });
          })
        }
        confirmLoading={adbConnectMutation.isPending}
        okText="连接"
        cancelText="取消"
        destroyOnClose
      >
        <Form form={connectForm} layout="vertical" initialValues={{ port: 5555 }}>
          <Form.Item
            name="ip"
            label="设备 IP / 主机名"
            rules={[
              { required: true, message: "请输入设备 IP 或主机名" },
              {
                pattern: /^[a-zA-Z0-9.:_-]+$/,
                message: "仅支持 IPv4 / IPv6 / 主机名",
              },
            ]}
          >
            <Input placeholder="例如 192.168.1.100" autoFocus />
          </Form.Item>
          <Form.Item
            name="port"
            label="adbd 端口"
            rules={[{ required: true, message: "请输入端口" }]}
            extra="默认 5555；Android 11+ 无线调试端口见开发者选项"
          >
            <InputNumber
              min={1}
              max={65535}
              style={{ width: "100%" }}
              placeholder="5555"
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export function MachinesPage() {
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const { ref, height } = useFillHeight<HTMLDivElement>();
  const { theme } = useAppTheme();
  const isWorkbench = theme.shell === "workbench";
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Engine | null>(null);
  const [expandedRowKeys, setExpandedRowKeys] = useState<number[]>([]);
  const [form] = Form.useForm();
  const connectionMode = Form.useWatch("connection", form) ?? "agent";

  const enginesQuery = useQuery({
    queryKey: ["engines"],
    queryFn: () => getEngineList(),
    refetchInterval: 5000,
  });

  const engines = enginesQuery.data ?? [];
  const connectedCount = engines.filter(
    (engine) => engine.status === "connected",
  ).length;
  const disconnectedCount = engines.length - connectedCount;

  const closeModal = () => {
    setModalOpen(false);
    setEditing(null);
    form.resetFields();
  };

  const openCreate = () => {
    setEditing(null);
    form.resetFields();
    form.setFieldsValue({ connection: "agent", ssh_port: 22 });
    setModalOpen(true);
  };

  const openEdit = (engine: Engine) => {
    setEditing(engine);
    form.resetFields();
    form.setFieldsValue({
      name: engine.name || engine.host,
      host: engine.host,
      connection: engine.kind === "ssh" ? "ssh" : "agent",
      port: engine.kind === "ssh" ? undefined : engine.port,
      ssh_port: engine.kind === "ssh" ? engine.ssh_port : 22,
      ssh_username: engine.ssh_username ?? undefined,
      // Secrets are never returned by the API: leave the fields blank to
      // keep the stored value, type a new one to rotate it.
      token: undefined,
      ssh_password: undefined,
      adb_path: engine.adb_path ?? undefined,
    });
    setModalOpen(true);
  };

  const createMutation = useMutation({
    mutationFn: createEngine,
    onSuccess: (engine, _vars, context) => {
      void context;
      queryClient.invalidateQueries({ queryKey: ["engines"] });
      closeModal();
      message.success(`机器「${engine.name || engine.host}」已登记`);
    },
    onError: (error: Error) => message.error(error.message || "登记失败"),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: {
      id: number;
      body: Parameters<typeof updateEngine>[1];
    }) => updateEngine(payload.id, payload.body),
    onSuccess: (engine) => {
      queryClient.invalidateQueries({ queryKey: ["engines"] });
      queryClient.invalidateQueries({ queryKey: ["devices"] });
      closeModal();
      message.success(`机器「${engine.name || engine.host}」配置已保存`);
    },
    onError: (error: Error) => message.error(error.message || "保存失败"),
  });

  const testMutation = useMutation({
    mutationFn: (engineId: number) => testEngine(engineId),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["engines"] });
      message.success(`连接成功，探测到 ${result.device_count} 台设备`);
    },
    onError: (error: Error) => message.error(error.message || "连接测试失败"),
  });

  const deleteMutation = useMutation({
    mutationFn: (engineId: number) => deleteEngine(engineId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["engines"] });
      queryClient.invalidateQueries({ queryKey: ["devices"] });
      message.success("机器已删除");
    },
    onError: (error: Error) => message.error(error.message || "删除失败"),
  });

  const confirmDelete = (engine: Engine) => {
    modal.confirm({
      title: "删除该机器？",
      content: "该机器下的设备记录也会一并删除",
      okText: "删除",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: () => deleteMutation.mutate(engine.id),
    });
  };

  const columns: TableProps<Engine>["columns"] = [
    {
      title: "名称",
      dataIndex: "name",
      key: "name",
      width: 250,
      render: (value: string | null, record) => {
        const meta = KIND_META[record.kind] ?? {
          label: record.kind,
          color: undefined,
          hint: "",
        };
        return (
          <div className="device-name">
            <Space size={6}>
              <Typography.Text strong>{value || record.host}</Typography.Text>
              <Tag color={meta.color}>{meta.label}</Tag>
            </Space>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {meta.hint}
            </Typography.Text>
            {record.kind === "ssh" ? (
              <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                {record.has_ssh_password
                  ? "已保存 SSH 密码"
                  : "使用本机 SSH 密钥"}
              </Typography.Text>
            ) : null}
          </div>
        );
      },
    },
    {
      title: "地址",
      key: "address",
      width: 190,
      render: (_, record) => (
        <Typography.Text
          type="secondary"
          copyable
          style={{ fontFamily: "ui-monospace, SFMono-Regular, monospace", fontSize: 12 }}
        >
          {record.host}:{record.port}
        </Typography.Text>
      ),
    },
    {
      title: "状态",
      dataIndex: "status",
      key: "status",
      width: 100,
      render: (value: string, record) => (
        <Space size={6}>
          <Badge
            status={(engineStatusColor[value] ?? "default") as "success" | "default" | "error" | "warning"}
            text={engineStatusLabel[value] ?? value}
          />
          {record.last_error ? (
            <Tooltip title={record.last_error}>
              <ExclamationCircleOutlined style={{ color: "#ff4d4f" }} />
            </Tooltip>
          ) : null}
        </Space>
      ),
    },
    {
      title: "设备数",
      dataIndex: "device_count",
      key: "device_count",
      width: 84,
      render: (value: number) => (
        <Tag
          color={value > 0 ? "blue" : undefined}
          style={{
            minWidth: 34,
            marginInlineEnd: 0,
            textAlign: "center",
            borderRadius: 999,
          }}
        >
          {value}
        </Tag>
      ),
    },
    {
      title: "最后探测",
      dataIndex: "last_seen",
      key: "last_seen",
      width: 170,
      render: (value: string | null) => (
        <Space direction="vertical" size={0}>
          <Typography.Text style={{ fontSize: 12 }}>
            {formatRelativeTime(value)}
          </Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 11 }}>
            {formatServerTime(value)}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "操作",
      key: "actions",
      width: 250,
      render: (_, record) => (
        <Space size={4}>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => openEdit(record)}
          >
            编辑
          </Button>
          <Button
            size="small"
            icon={<ApiOutlined />}
            loading={
              testMutation.isPending && testMutation.variables === record.id
            }
            onClick={() => testMutation.mutate(record.id)}
          >
            测试连接
          </Button>
          <Dropdown
            menu={{
              items: [
                {
                  key: "delete",
                  danger: true,
                  icon: <DeleteOutlined />,
                  label: "删除机器",
                  disabled: record.kind === "local",
                },
              ],
              onClick: ({ key }) => {
                if (key === "delete") confirmDelete(record);
              },
            }}
          >
            <Tooltip title="更多操作">
              <Button size="small" icon={<MoreOutlined />} />
            </Tooltip>
          </Dropdown>
        </Space>
      ),
    },
  ];

  return (
    <div className="page-fill">
      {isWorkbench ? (
        <>
          <div className="wb-pagehead">
            <div className="wb-titles">
              <div className="wb-title">远程机器</div>
              <div className="wb-sub">
                登记本机与远程 agent / SSH 机器；点「查看设备」展开该机器挂载的设备
              </div>
            </div>
            <div className="wb-head-actions">
              <Button
                icon={<ReloadOutlined />}
                loading={enginesQuery.isFetching}
                onClick={() => void enginesQuery.refetch()}
              >
                重新探测
              </Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                新增机器
              </Button>
            </div>
          </div>
          <div className="wb-stats">
            <div className="wb-stat is-ok">
              <div className="wb-stat-head">
                <span className="wb-stat-ico">
                  <CloudServerOutlined />
                </span>
                已连接机器
              </div>
              <div className="wb-stat-val">
                {connectedCount}
                <small>/ {engines.length} 台</small>
              </div>
            </div>
            <div className="wb-stat">
              <div className="wb-stat-head">
                <span className="wb-stat-ico">
                  <ClusterOutlined />
                </span>
                挂载设备总数
              </div>
              <div className="wb-stat-val">
                {engines.reduce((sum, engine) => sum + (engine.device_count ?? 0), 0)}
                <small>台</small>
              </div>
            </div>
            <div className="wb-stat">
              <div className="wb-stat-head">
                <span className="wb-stat-ico">
                  <SafetyOutlined />
                </span>
                已配置密钥
              </div>
              <div className="wb-stat-val">
                {engines.filter((engine) => engine.has_ssh_password).length}
                <small>台</small>
              </div>
            </div>
            <div className="wb-stat is-warn">
              <div className="wb-stat-head">
                <span className="wb-stat-ico">
                  <WarningOutlined />
                </span>
                连接异常
              </div>
              <div className="wb-stat-val">
                {disconnectedCount}
                <small>台</small>
              </div>
            </div>
          </div>
        </>
      ) : null}

      <div className={isWorkbench ? "page-hero is-hidden" : "page-hero"}>
        <div className="page-hero-main">
          <span className="page-hero-icon">
            <CloudServerOutlined />
          </span>
          <div>
            <div className="page-hero-title">远程机器连接配置</div>
            <div className="page-hero-subtitle">
              登记本机与远程 agent / SSH 机器；点行首 + 展开查看并设置设备
            </div>
          </div>
        </div>
        <div className="page-hero-stats">
          <div className="hero-stat">
            <span className="hero-stat-value">{engines.length}</span>
            <span className="hero-stat-label">机器</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-value is-success">
              {connectedCount}
            </span>
            <span className="hero-stat-label">已连接</span>
          </div>
          <div className="hero-stat">
            <span
              className={
                disconnectedCount > 0
                  ? "hero-stat-value is-warning"
                  : "hero-stat-value"
              }
            >
              {disconnectedCount}
            </span>
            <span className="hero-stat-label">未连接</span>
          </div>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>
          新增机器
        </Button>
      </div>

      {enginesQuery.isError ? (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          message="机器列表加载失败"
          description={extractErrorMessage(enginesQuery.error)}
          action={
            <Button size="small" onClick={() => enginesQuery.refetch()}>
              重试
            </Button>
          }
        />
      ) : null}

      {isWorkbench ? (
        <div className="wb-machine-grid">
          {engines.map((engine) => (
            <Fragment key={engine.id}>
            <div className="wb-machine">
              <div className="wb-machine-top">
                <span className="wb-machine-ico">
                  <CloudServerOutlined />
                </span>
                <span className="wb-machine-name">
                  <b>{engine.name || engine.host}</b>
                  <span>
                    {engine.kind} · {engine.host}:{engine.port}
                  </span>
                </span>
                <Badge
                  className="wb-machine-badge"
                  status={
                    (engineStatusColor[engine.status] ??
                      "default") as "success" | "default" | "error" | "warning"
                  }
                  text={engineStatusLabel[engine.status] ?? engine.status}
                />
              </div>
              <div className="wb-kv">
                <div>
                  <label>地址 / 端口</label>
                  <strong>
                    {engine.host} : {engine.port}
                  </strong>
                </div>
                <div>
                  <label>
                    {engine.status === "connected" ? "在线设备" : "上次探到设备"}
                  </label>
                  <strong>
                    {engine.device_count ?? 0} 台
                    {engine.status === "connected" ? null : (
                      <Tooltip title="这台机器当前不通，上面的数字是最后一次成功探测的结果">
                        <ExclamationCircleOutlined
                          style={{ color: "#d97706", marginLeft: 6 }}
                        />
                      </Tooltip>
                    )}
                  </strong>
                </div>
                <div>
                  <label>认证方式</label>
                  <strong>
                    {engine.kind === "ssh"
                      ? engine.has_ssh_password
                        ? "共享密钥 + SSH 密码"
                        : "使用本机 SSH 密钥"
                      : "本机 adb"}
                  </strong>
                </div>
                <div>
                  <label>最后探测</label>
                  <strong>
                    {formatRelativeTime(engine.last_seen)}
                    <Typography.Text
                      type="secondary"
                      style={{ fontSize: 10.5, fontWeight: 400 }}
                    >
                      {" "}
                      {formatServerTime(engine.last_seen)}
                    </Typography.Text>
                  </strong>
                </div>
              </div>
              <div className="wb-machine-foot">
                <Button
                  size="small"
                  onClick={() =>
                    setExpandedRowKeys((keys) =>
                      keys.includes(engine.id)
                        ? keys.filter((id) => id !== engine.id)
                        : [...keys, engine.id],
                    )
                  }
                >
                  查看设备
                </Button>
                <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(engine)}>
                  编辑
                </Button>
                <Button
                  size="small"
                  icon={<ApiOutlined />}
                  loading={
                    testMutation.isPending && testMutation.variables === engine.id
                  }
                  onClick={() => testMutation.mutate(engine.id)}
                >
                  测试连接
                </Button>
              </div>
            </div>
            {expandedRowKeys.includes(engine.id) ? (
              <div className="wb-machine-expand">
                <MachineDevicesPanel engine={engine} />
              </div>
            ) : null}
            </Fragment>
          ))}
        </div>
      ) : null}

      <div
        ref={ref}
        className={isWorkbench ? "table-fill is-hidden" : "table-fill machine-table-card"}
      >
        <Table
          rowKey="id"
          size="small"
          dataSource={engines}
          columns={columns}
          loading={enginesQuery.isPending}
          sticky
          scroll={{ x: columnsMinWidth(columns ?? [], 52), y: height }}
          pagination={false}
          expandable={{
            expandedRowKeys,
            onExpandedRowsChange: (keys) =>
              setExpandedRowKeys(keys.map((key) => Number(key))),
            expandedRowRender: (engine) => (
              <MachineDevicesPanel engine={engine} />
            ),
            columnWidth: 52,
            expandIcon: ({ expanded, onExpand, record }) => (
              <Button
                type="text"
                size="small"
                className="machine-expand-btn"
                icon={expanded ? <MinusOutlined /> : <PlusOutlined />}
                onClick={(event) => {
                  event.stopPropagation();
                  onExpand(record, event);
                }}
              />
            ),
          }}
          locale={{ emptyText: "暂无机器，点击右上角新增" }}
        />
      </div>

      <Modal
        title={editing ? "编辑机器" : "新增远程机器"}
        className="machine-modal"
        open={modalOpen}
        onCancel={closeModal}
        onOk={() => form.submit()}
        confirmLoading={
          editing ? updateMutation.isPending : createMutation.isPending
        }
        okText={editing ? "保存" : "登记并探测"}
        cancelText="取消"
        forceRender
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => {
            const isSsh = values.connection === "ssh";
            const body = {
              name: values.name,
              host: values.host,
              port: isSsh ? (values.ssh_port ?? 22) : values.port,
              adb_path: values.adb_path ?? undefined,
              ...(isSsh
                ? {
                    ssh_port: values.ssh_port ?? 22,
                    ssh_username: values.ssh_username,
                    // Blank means "keep the stored secret" while editing.
                    ssh_password: values.ssh_password || undefined,
                  }
                : { token: values.token || undefined }),
            };
            if (editing) {
              updateMutation.mutate({ id: editing.id, body });
            } else {
              createMutation.mutate({
                ...body,
                kind: isSsh ? "ssh" : "remote",
              });
            }
          }}
        >
          <Form.Item
            name="name"
            label="名称"
            rules={[{ required: true, message: "请输入名称" }]}
          >
            <Input placeholder="例如：虚拟机" prefix={<ApiOutlined />} />
          </Form.Item>
          <Form.Item
            name="host"
            label="主机地址"
            rules={[{ required: true, message: "请输入主机地址" }]}
            extra={
              editing?.kind === "local"
                ? "本机机器走本机 adb，地址固定不可修改"
                : undefined
            }
          >
            <Input
              placeholder="例如：192.168.114.130"
              disabled={editing?.kind === "local"}
            />
          </Form.Item>
          <Form.Item
            name="connection"
            label="连接方式"
            initialValue="agent"
            extra={editing ? "登记后连接方式锁定，不可切换" : undefined}
          >
            <Radio.Group
              disabled={Boolean(editing)}
              className="conn-mode-group"
            >
              <Radio value="agent" className="conn-mode-card">
                <span className="conn-mode-body">
                  <span className="conn-mode-name">部署 agent（MDD 端口）</span>
                  <span className="conn-mode-desc">受控设备功能最全，需安装 agent</span>
                </span>
              </Radio>
              <Radio value="ssh" className="conn-mode-card">
                <span className="conn-mode-body">
                  <span className="conn-mode-name">SSH 直连（无需部署）</span>
                  <span className="conn-mode-desc">零部署，凭 SSH 账号密码接入</span>
                </span>
              </Radio>
            </Radio.Group>
          </Form.Item>

          {connectionMode === "agent" ? (
            <>
              <Form.Item
                name="port"
                label="agent 端口"
                rules={[{ required: true, message: "请输入端口" }]}
                extra={
                  editing?.kind === "local"
                    ? "随本机 adb 配置，不可修改"
                    : undefined
                }
              >
                <InputNumber
                  min={1}
                  max={65535}
                  style={{ width: "100%" }}
                  placeholder="12345"
                  disabled={editing?.kind === "local"}
                />
              </Form.Item>
              <Form.Item
                name="token"
                label="共享密钥"
                extra={
                  editing
                    ? "留空表示保留现有密钥；填写新值才会替换"
                    : "设备侧 agent 的认证密钥；留空表示不启用认证"
                }
              >
                <Input.Password placeholder="例如：a-long-random-secret" />
              </Form.Item>
            </>
          ) : (
            <>
              <Form.Item
                name="ssh_port"
                label="SSH 端口"
                rules={[{ required: true, message: "请输入 SSH 端口" }]}
              >
                <InputNumber min={1} max={65535} style={{ width: "100%" }} placeholder="22" />
              </Form.Item>
              <Form.Item
                name="ssh_username"
                label="SSH 用户名"
                rules={[{ required: true, message: "请输入用户名" }]}
              >
                <Input placeholder="例如：test" />
              </Form.Item>
              <Form.Item
                name="ssh_password"
                label="SSH 密码"
                extra={
                  editing
                    ? "留空表示保留已保存的密码；填写新值才会替换"
                    : "留空时使用本机已配置的 SSH 密钥免密登录"
                }
              >
                <Input.Password placeholder="用户密码；内网环境请知悉保管范围" />
              </Form.Item>
            </>
          )}
          <Form.Item name="adb_path" label="adb 路径（可选）">
            <Input placeholder="adb 不在 PATH 时填写，例如 /usr/lib/android-sdk/platform-tools/adb" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
