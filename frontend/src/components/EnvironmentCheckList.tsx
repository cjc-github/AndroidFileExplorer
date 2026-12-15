import { useState } from "react";
import { App, Button, Tooltip, Typography } from "antd";
import {
  CheckCircleFilled,
  CopyOutlined,
  ExclamationCircleFilled,
  InfoCircleOutlined,
} from "@ant-design/icons";

import type { EnvironmentCheckItem } from "@/api/types";
import { copyTextToClipboard } from "@/utils/clipboard";

/**
 * 环境自检结果列表。
 *
 * 三态视觉统一：正常（绿勾）/ 必填缺失（红）/ 可选警告（橙）。有修复命令的
 * 项把命令放进独立的命令块，配一个复制按钮——比 antd 的 code 标签更易读，
 * 也不容易和正文混在一起。
 */
export function EnvironmentCheckList({ checks }: { checks: EnvironmentCheckItem[] }) {
  const { message } = App.useApp();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const failed = checks.filter((item) => !item.ok);
  const blocking = failed.filter((item) => item.required);
  const allOk = failed.length === 0;

  const copyFix = async (item: EnvironmentCheckItem) => {
    const ok = await copyTextToClipboard(item.fix ?? "");
    if (ok) {
      setCopiedKey(item.key);
      window.setTimeout(() => setCopiedKey(null), 2000);
      message.success("命令已复制");
    } else {
      message.error("复制失败，请手动选择命令");
    }
  };

  return (
    <div className="env-check">
      {/* 汇总条：一眼看出整体是否就绪 */}
      <div className={`env-check-summary ${allOk ? "is-ok" : blocking.length ? "is-error" : "is-warn"}`}>
        <span className="env-check-summary-icon">
          {allOk ? <CheckCircleFilled /> : <ExclamationCircleFilled />}
        </span>
        <div className="env-check-summary-text">
          <b>
            {allOk
              ? "环境检查通过"
              : blocking.length
                ? `有 ${blocking.length} 项必需能力缺失`
                : "核心能力就绪，有可选项待完善"}
          </b>
          <span>
            {checks.length - failed.length} / {checks.length} 项正常
            {allOk ? "，可以正常使用全部功能" : "，下方标出需要处理的项目"}
          </span>
        </div>
      </div>

      <div className="env-check-list">
        {checks.map((item) => {
          const level = item.ok ? "ok" : item.required ? "error" : "warn";
          return (
            <div key={item.key} className={`env-check-item is-${level}`}>
              <span className="env-check-item-icon" aria-hidden>
                {item.ok ? <CheckCircleFilled /> : <ExclamationCircleFilled />}
              </span>
              <div className="env-check-item-body">
                <div className="env-check-item-head">
                  <Typography.Text strong className="env-check-item-label">
                    {item.label}
                  </Typography.Text>
                  {!item.required ? (
                    <span className="env-check-item-optional">可选</span>
                  ) : null}
                  {item.ok ? null : (
                    <span className={`env-check-item-state is-${level}`}>
                      {item.required ? "缺失" : "警告"}
                    </span>
                  )}
                </div>

                {/* 正常项把版本信息当作次级说明；异常项把原因放在这行 */}
                <div className="env-check-item-message">{item.message}</div>

                {!item.ok && item.fix ? (
                  <div className="env-check-fix">
                    <div className="env-check-fix-label">
                      <InfoCircleOutlined /> 处理方式
                    </div>
                    <div className="env-check-fix-command">
                      <code>{item.fix}</code>
                      <Tooltip title={copiedKey === item.key ? "已复制" : "复制命令"}>
                        <Button
                          type="text"
                          size="small"
                          className="env-check-fix-copy"
                          icon={<CopyOutlined />}
                          onClick={() => void copyFix(item)}
                          aria-label="复制处理命令"
                        />
                      </Tooltip>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
