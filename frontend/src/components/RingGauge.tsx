/**
 * 小环形仪表（工作台外壳用）。
 *
 * 优化稿里 CPU / 内存两列用的是 34px 的环形进度 + 右侧数字，这里照搬：比纯
 * 文字更容易扫出「哪台机器快满了」。
 */
export function RingGauge({
  percent,
  label,
  hint,
}: {
  /** 0-100；null 表示没有采样值 */
  percent: number | null | undefined;
  /** 环中心的数值文本 */
  label: string;
  /** 环下方的补充说明（核数、频率…） */
  hint?: string;
}) {
  const size = 34;
  const stroke = 4;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const value =
    percent === null || percent === undefined
      ? null
      : Math.max(0, Math.min(100, percent));
  const offset = value === null ? circumference : (circumference * (100 - value)) / 100;
  const level = value === null ? "none" : value >= 90 ? "danger" : value >= 60 ? "warn" : "ok";

  return (
    <div className="wb-mini-wrap">
      <svg className={`wb-mini ${level}`} viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        <circle
          className="wb-mini-track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
        />
        <circle
          className="wb-mini-bar"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="wb-mini-txt">
        <b>{label}</b>
        {hint ? <span className="wb-sub-txt">{hint}</span> : null}
      </div>
    </div>
  );
}

/** 用量条（存储列）：细条 + 百分比，>=60% 转警告色、>=90% 转危险色。 */
export function UsageBar({
  percent,
  label,
  hint,
}: {
  percent: number | null;
  label: string;
  hint?: string;
}) {
  const level =
    percent === null ? "none" : percent >= 90 ? "danger" : percent >= 60 ? "warn" : "ok";
  return (
    <div className="wb-usage">
      <div className="wb-sub-txt">
        {label}
        <b className={level}>{percent === null ? "-" : `${percent.toFixed(0)}%`}</b>
      </div>
      <div className="wb-bar-line">
        <i className={level} style={{ width: `${percent ?? 0}%` }} />
      </div>
      {hint ? <div className="wb-sub-txt">{hint}</div> : null}
    </div>
  );
}
