import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  InputNumber,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { ExclamationCircleFilled, ReloadOutlined } from "@ant-design/icons";

import { getSettings, updateSettings } from "@/api";
import { extractErrorMessage } from "@/api/request";
import { useEnvironmentCheck } from "@/hooks/useEnvironmentCheck";
import { THEMES, type ThemeKey } from "@/theme/themes";
import { useAppTheme } from "@/theme/ThemeProvider";

const SECTIONS = [
  { key: "general", label: "平台设置" },
  { key: "theme", label: "界面风格" },
  { key: "environment", label: "环境自检" },
  { key: "archive", label: "设计稿存档" },
] as const;

type SectionKey = (typeof SECTIONS)[number]["key"];

export function SettingsPage() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const { themeKey, theme, setThemeKey } = useAppTheme();

  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
  });
  const environmentQuery = useEnvironmentCheck();

  const saveMutation = useMutation({
    mutationFn: updateSettings,
    onSuccess: (saved) => {
      queryClient.setQueryData(["settings"], saved);
      message.success("设置已保存，立即生效");
    },
    onError: (error: Error) => message.error(error.message || "保存失败"),
  });

  const [form] = Form.useForm();
  const values = settingsQuery.data;

  // 左右两栏（方案 A）：左栏是区块标题菜单，右栏显示对应的具体实现。
  // 四个 pane 常驻挂载、仅用 CSS 隐藏，切换时未保存的表单编辑不丢失。
  const [activeSection, setActiveSection] = useState<SectionKey>("general");

  return (
    <div className="settings-layout">
      <nav className="settings-nav" aria-label="设置页区块导航">
        {SECTIONS.map((section) => (
          <button
            key={section.key}
            type="button"
            className={
              activeSection === section.key
                ? "settings-nav-item is-active"
                : "settings-nav-item"
            }
            onClick={() => setActiveSection(section.key)}
          >
            {section.label}
          </button>
        ))}
      </nav>
      <div className="settings-panel">
      <div
        className={
          activeSection === "general"
            ? "settings-pane is-active"
            : "settings-pane"
        }
      >
      <Card
        title="平台设置"
        loading={settingsQuery.isLoading}
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          保存后立即生效，无需重启后端。
        </Typography.Paragraph>

        {settingsQuery.isError ? (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
            message="设置加载失败"
            description={extractErrorMessage(settingsQuery.error)}
            action={
              <Button size="small" onClick={() => settingsQuery.refetch()}>
                重试
              </Button>
            }
          />
        ) : null}

        {values ? (
          <Form
            form={form}
            layout="vertical"
            initialValues={values}
            onFinish={(payload) => saveMutation.mutate(payload)}
          >
            <Form.Item
              name="sync_interval_seconds"
              label="设备列表刷新间隔（秒）"
              extra="设备资源页、文件选择页和文件浏览页的设备状态刷新周期，1–60 秒"
              rules={[{ required: true, message: "请输入刷新间隔" }]}
            >
              <InputNumber min={1} max={60} style={{ width: 160 }} />
            </Form.Item>

            <Form.Item
              name="auto_sync_seconds"
              label="自动同步间隔（秒）"
              extra="后台自动发现设备的周期；0 表示后台不再周期探测（设备页/文件选择页打开期间仍会做恢复性同步，也可点击「同步」手动刷新）"
              rules={[{ required: true, message: "请输入自动同步间隔" }]}
            >
              <InputNumber min={0} max={86400} style={{ width: 160 }} />
            </Form.Item>

            <Form.Item
              name="auto_root"
              label="自动尝试 root"
              valuePropName="checked"
              extra="每次同步后，自动对未 root 的在线设备执行 adb root；生产版本设备会被拒绝并记录日志"
            >
              <Switch />
            </Form.Item>

            <Button type="primary" loading={saveMutation.isPending} htmlType="submit">
              保存设置
            </Button>
          </Form>
        ) : null}
      </Card>

      </div>
      <div
        className={
          activeSection === "theme" ? "settings-pane is-active" : "settings-pane"
        }
      >
      <Card
        title="界面风格"
        extra={<Tag color={theme.dark ? "purple" : "blue"}>{theme.dark ? "深色" : "浅色"}</Tag>}
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          选择整套界面的配色，选中立即生效，并记在当前浏览器（localStorage），不写入后端设置。
        </Typography.Paragraph>
        <Space direction="vertical" size={8} style={{ width: "100%", maxWidth: 460 }}>
          <Select
            aria-label="界面风格"
            value={themeKey}
            style={{ width: "100%" }}
            options={THEMES.map((item) => ({
              value: item.key,
              label: (
                <Space size={8}>
                  <span
                    className="theme-swatch"
                    style={{
                      background: `linear-gradient(135deg, ${item.preview.surface} 0 52%, ${item.preview.brand} 52% 100%)`,
                    }}
                  />
                  <span>{item.label}</span>
                </Space>
              ),
            }))}
            onChange={(value: ThemeKey) => {
              setThemeKey(value);
              const picked = THEMES.find((item) => item.key === value);
              message.success(`已切换到「${picked?.label ?? value}」`);
            }}
          />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {theme.hint}
          </Typography.Text>
        </Space>
      </Card>

      </div>
      <div
        className={
          activeSection === "environment"
            ? "settings-pane is-active"
            : "settings-pane"
        }
      >
      <Card
        title="环境自检"
        loading={environmentQuery.isLoading}
        extra={
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={environmentQuery.isFetching}
            onClick={() => environmentQuery.refetch()}
          >
            重新检查
          </Button>
        }
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          检查 Python、后端依赖、adb、SSH 直连依赖（asyncssh）与数据目录写权限。
          标为「可选」的项只影响对应能力，不阻止其他功能运行。
        </Typography.Paragraph>

        {environmentQuery.isError ? (
          <Alert
            type="error"
            showIcon
            message="环境自检失败"
            description={extractErrorMessage(environmentQuery.error)}
            action={
              <Button size="small" onClick={() => environmentQuery.refetch()}>
                重试
              </Button>
            }
          />
        ) : null}

        {environmentQuery.data ? (
          <Space direction="vertical" size={12} style={{ width: "100%" }}>
            {environmentQuery.data.checks.map((item) => (
              <div key={item.key}>
                <Space size={8} wrap>
                  <Tag
                    color={
                      item.ok ? "success" : item.required ? "error" : "warning"
                    }
                  >
                    {item.ok ? "正常" : item.required ? "缺失" : "警告"}
                  </Tag>
                  <Typography.Text strong>{item.label}</Typography.Text>
                  {!item.required ? (
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      可选
                    </Typography.Text>
                  ) : null}
                  {!item.ok ? (
                    <Tooltip
                      title={item.message}
                      styles={{
                        body: {
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-word",
                          maxHeight: 260,
                          overflowY: "auto",
                        },
                      }}
                      overlayStyle={{ maxWidth: 480 }}
                    >
                      <ExclamationCircleFilled
                        aria-label={`${item.label}：${item.message}`}
                        style={{
                          color: item.required ? "#ff4d4f" : "#faad14",
                          fontSize: 14,
                          cursor: "help",
                        }}
                      />
                    </Tooltip>
                  ) : null}
                </Space>
                {item.ok ? (
                  <div>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {item.message}
                    </Typography.Text>
                  </div>
                ) : null}
                {!item.ok && item.fix ? (
                  <Typography.Text
                    code
                    copyable
                    style={{
                      display: "block",
                      marginTop: 4,
                      fontSize: 12,
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {item.fix}
                  </Typography.Text>
                ) : null}
              </div>
            ))}
          </Space>
        ) : null}
      </Card>

      </div>
      <div
        className={
          activeSection === "archive"
            ? "settings-pane is-active"
            : "settings-pane"
        }
      >
      <Card
        title="设计稿存档"
        extra={<Typography.Text type="secondary" style={{ fontSize: 12 }}>只读参照</Typography.Text>}
      >
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          2026-11 评审时做的四套静态对照稿：独立 HTML、自带切换器，保留为对照留档。
          其中「双主题对照稿」的样式已集成到上面「界面风格」里的
          <Typography.Text strong> AFE 工作台（浅色 / 深色）</Typography.Text>
          —— 真正生效的仍是上面的「界面风格」，这里的链接只读不改当前界面。
        </Typography.Paragraph>
        <Space size={8} wrap>
          <Button href="/ui-preview/preview-all.html" target="_blank" rel="noreferrer">
            四风格对照稿
          </Button>
          <Button href="/ui-preview/optimized-ui.html" target="_blank" rel="noreferrer">
            双主题对照稿
          </Button>
          <Button href="/ui-preview/index.html" target="_blank" rel="noreferrer" type="text">
            方案说明
          </Button>
        </Space>
      </Card>
      </div>
      </div>
    </div>
  );
}
