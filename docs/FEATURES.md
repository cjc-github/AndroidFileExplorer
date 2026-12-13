# 功能点实现清单

> 以真机验证与自动化测试为勾选依据。每个 ✓ 都有对应的验证记录：
> 真机（192.168.114.130 / emulator-5554）、`pytest`（208 passed）、前端 `vitest`（43 passed）
> 或门禁（`scripts/verify.sh` 六步全绿）。
> 未勾选项为已知的待实现功能，按优先级排列。

最后更新：2026-12-12 · 前端 vitest 43 passed · 后端 pytest 208 passed · 渲染门禁 5 页全 PASS（CI 已纳入）

---

## 一、核心需求（项目立项的四条）

### 1. 设备发现与目录浏览

- [x] 发现**本机** Android 设备（adb，`LocalAdbTransport`）
- [x] 发现**远程机器**上的 Android 设备（MDD 协议，`RemoteEngineTransport`）
- [x] 浏览设备的文件目录结构（`ls -la`，toybox 兼容）
- [x] 面包屑导航，逐级可点击返回上级
- [x] 路径直达框（如 `/data/local/tmp`）
- [x] 访问受限目录时报错并说明原因（403 + 中文提示 + root 指引）
- [x] 多台机器并发同步设备清单（`asyncio.gather`，单机故障不拖慢整体）
- [x] 设备唯一标识跨重连稳定（`sha1("hw|" + ro.serialno)`）
- [x] 同一台设备经多个 agent 发现只登记一次（设备身份不依赖接入路径）
- [x] 远程机器命令连接池（默认 4 条常驻 MDD 连接，不同设备命令互不排队；坏连接自愈、机器刚失败时短暂跳过）
- [x] 同一台机器只登记一次（`(kind, host, port)` 唯一索引，重复登记返回 400）

### 2. 文件拉取与上传

- [x] 从设备拉取文件（设备 → agent → 服务器暂存 → **浏览器下载**，`GET .../files/download`）
- [x] 设备侧 agent 实现文件传输协议（`FILE_PUSH` 字节流 + md5 校验 / `FILE_PULL` 回传字节流 + md5 校验）
- [x] 上传本地文件到设备指定目录（`push` / multipart 上传）
- [x] 上传流式落盘（分块写盘，2GiB 上限不再整体进内存；推送后删除暂存副本）
- [x] 落地文件唯一命名（不同设备同名文件不互相覆盖）+ 过期自动清理（`STAGING_MAX_AGE_HOURS`，默认 24h）
- [x] 文件大小、权限、属主、修改时间展示
- [x] 命令注入防护（设备路径白名单，`$(id)` / `;` / `` ` `` / `|` 等一律 400）

### 3. 运行状态轮询

- [x] 前台按平台设置刷新设备运行状态（默认 3 秒）
- [x] CPU 使用率（经典外壳为文本描述「使用率 xx%」+ 硬件信息；工作台外壳为环形仪表）
- [x] CPU 硬件信息：核心数（/proc/cpuinfo）+ 最高频率（cpufreq sysfs，垃圾值防御）+ SoC 平台（ro.board.platform），圆环下方副标题展示，模拟器无有效值时正确留空
- [x] CPU 实时频率：`scaling_cur_freq` 随指标一起采样，多核取平均，圆环下方显示「当前 / 最高」频率
- [x] 存储用量：同一次 shell 采集 `/data`、`/sdcard` 的 `df -k`，列表显示已用 / 总量 / 百分比（工作台外壳为细条用量图），详情抽屉显示完整信息
- [x] 服务端排序：设备名、最后在线按全量数据排序（跨页有效）
- [x] 设备详情抽屉：完整软硬件属性、指标、存储、root 与时间信息
- [x] 内存使用率 + 已用 / 总量（经典外壳上下排列；工作台外壳为环形仪表）
- [x] 指标采集缓存（2.5s TTL，避免重复打设备）
- [x] 设备品牌 / 型号展示（`getprop` 惰性缓存）
- [x] root 状态探测缓存（15s TTL，root/unroot 后自动失效，轮询不再每次打设备）
- [x] 设备列表指标并发采样（多设备互不排队）

### 4. 唯一标识与生命周期

- [x] 每台机器（engine）与设备（device）入库并绑定唯一 UID
- [x] 设备连接 / 断开（网络设备 `adb connect` / `disconnect`）
- [x] 设备在线 / 离线 / 异常 / 未授权状态流转
- [x] 主动断开等用户操作与"设备自己掉线"区分展示
- [x] 设备别名（alias）：设备名可点击改名，列表即显
- [x] 是否 root 实时探测（`id` → `uid=0`），root 标签显示在设备名旁
- [x] 设备静态属性入表：CPU 架构（`ro.product.cpu.abi`）、Android 版本 + API level（一次 `getprop` 全量采集，惰性缓存，落库）
- [x] 轮询路径的设备属性变更真正落库（修复 `list_devices` 从不 commit 的缺陷）
- [x] 设备表操作列的单台 root 开关（尝试 root / 取消 root，按状态切换文案；入口收在行内 ⋮ 菜单，UI 点击 → 设备列 root 标签实时翻转）
- [x] 设备表瘦身（2026-11-13）：去掉「错误」「Root」两列，操作收进行内 ⋮ 菜单（详情 / root 切换 / 连接 / 断开），1440 屏无横向滚动；错误信息仍可从详情抽屉查看

---

## 二、三个独立界面（用户要求分开）

- [x] **远程机器连接配置** `/machines`（登记 / 测试连接 / 删除 / 设备数）
- [x] **设备资源管理** `/devices`（设备表 / 轮询 / 连接断开 / root 标识 / 批量操作）
- [x] **文件浏览** `/files` → `/devices/{uid}/files`（独立入口 + 设备选择页）

---

## 二½、SSH 直连接入（第二种远程接入方式，零部署）

- [x] 新增 `SshAdbTransport`：Web 界面填 SSH 用户名/密码即可接入，远程机器**无需部署任何组件**
- [x] 机器列表视觉对齐设备页：双行名称（主名 + 接入方式副标题）、语义色标签（本机 adb / agent / SSH 直连）、地址一键复制、设备数层次、错误信息省略+气泡
- [x] 功能与 agent 方式完全对等（设备发现 / 文件 / 指标 / root / 批量 / 设置——全部继承自 `Transport` 抽象）
- [x] 文件传输走 SFTP（设备 → 远程临时文件 → SFTP 回传服务器 → 浏览器）
- [x] SSH 密码按机器存库，API 永不回显（仅返回 `has_ssh_password` 布尔）；也支持不填密码走本机密钥
- [x] 远程 `adb` 不在 PATH 时可指定路径（`adb_path`）
- [x] 真机验证：128 → 130 SSH 通道完成设备发现 / 指标 / 文件浏览 / 下载 / 上传 / root 开关全链路
- [x] 单元测试：进程内 asyncssh 服务器验证密码认证三态（正确 / 错误 / 缺省回落密钥）

## 三、文件管理操作

- [x] 新建目录（`mkdir -p`，工具栏入口 + 弹窗）
- [x] 重命名 / 移动（行内按钮，`mv`）
- [x] 删除（行内红色按钮 + 二次确认，目录递删）
- [x] 关键字搜索（并发列举，6.2s → 0.6s）
- [x] 跳过伪文件系统（`/proc` `/sys` `/dev` 等）
- [x] 搜索结果截断提示（`truncated` → 页面 Alert）
- [x] 根目录保护（不能创建 / 重命名 / 删除 `/`）
- [x] 同名重命名拒绝（`mv a a` → 400「新名称与原名称相同」）
- [x] root 提权 / 取消提权（`adb root` / `adb unroot`，状态实时回写）
- [x] adbd 重启后等待设备恢复（避免"离线窗口"误报失败）
- [x] 取消 root 幂等（未 root 的设备执行 unroot 视为成功）
- [x] 多选批量删除（限并发执行，逐项反馈成功 / 失败原因，失败项保留选中）
- [x] 复制文件 / 目录（`cp -r`）
- [x] 修改权限（chmod + chown，格式校验）
- [x] 文本 / 图片预览（2MB 上限，二进制提示下载）
- [x] 目录打包下载（服务端 zip，200 文件 / 200MB / 6 层限制）
- [x] 搜索范围可选「当前目录 / 全设备」
- [x] 多文件顺序上传（进度、取消、覆盖确认、大文件不套用 60s 超时）
- [x] 下载进度 / 取消 / 错误提示；超大文件降级为浏览器下载
- [x] 符号链接可尝试进入并显示目标
- [x] 名称 / 时间 / 大小排序与条目数量提示
- [x] 大目录虚拟滚动（数千条目只渲染可视区）
- [x] 路径与搜索词同步到 URL（可分享 / 浏览器前进后退）

## 四、设备批量操作

- [x] 设备表多选（rowSelection）
- [x] 批量尝试 root / 批量取消 root（`POST /devices/batch/root`，并发执行）
- [x] 批量结果逐台反馈（成功 / 失败 + 各自原因，失败项保留选中便于重试）
- [x] 行级 loading（只显示当前操作设备）
- [x] 设备列表过滤（名称 / 型号 / 序列号 / UID / 品牌）与排序
- [x] `alias ?? model ?? serial` 统一命名（设备页 / 选择页 / 文件页）
- [x] 轮询失败后降级设备状态；每 30 秒恢复性全量同步
- [x] 机器编辑（保留设备记录，密钥/密码留空表示不修改）
- [x] SSH 密码状态展示（已保存密码 / 使用本机密钥）

---

## 五、自包含架构

- [x] 设备侧 agent 收进本项目（`agent/agent.py`，仅依赖 Python 标准库 + adb）
- [x] agent 协议与平台端一一对应（`命令执行成功` 信封 + `===END===`）
- [x] 一键部署：`scripts/install-agent.sh`（停旧 → 传输 → 启动 → 自检 → 登记）
- [x] 通过 MDD 通道自举部署（无需 SSH 免密）
- [x] agent 停止脚本（pid 文件 + `SHUTDOWN` 指令）
- [x] agent 命令白名单（只执行 adb 命令，其它一律拒绝）
- [x] agent 共享密钥认证（`AUTH <token>` 握手，错误 token 一条命令都执行不了）
- [x] 平台侧按机器存密钥（`EngineRecord.token`，登记表单可填）
- [x] agent adb 进程并发上限（`--max-concurrent`，默认 8）：多设备命令可并行
- [x] DB 轻量自动迁移（启动时补列，如 `token` / `alias` / `is_rooted` / `is_network_device`）
- [x] SQLite WAL（并发同步任务写库不再 `database is locked`）

---

## 六、质量保障

- [x] 后端单元 + 集成测试（208 passed，30 个测试文件）
- [x] 前端单元测试（vitest + happy-dom，43 用例：格式化工具 / 相对时间与时区 / 请求层错误提取 / `?token=` 引导 / ErrorBoundary / 表格高度扣除 hook / 界面风格与主题）
- [x] 机器状态不再谎报「已连接」：探测失败统一抛异常标 `error`（`list_devices` 不再吞错返回空列表；机器先写入连接缓存，失败也保留，不回落到本机传输），设备数显示历史值并加橙色角标说明
- [x] 时区修复：服务器时间戳按 UTC 解析（`parseServerDate` / `formatServerTime`），不再整体偏移 8 小时；设备侧文件时间保持设备本地时间
- [x] 机器弹窗连接方式改为卡片选择（agent / SSH 双卡片），登记后锁定不可切换；本机地址与端口固定不可改
- [x] 真实 uvicorn + 真实 HTTP 的端到端检查（`live_server_check`）
- [x] 真实浏览器逐页渲染检查（`render-check`，Chrome headless DOM 断言）
- [x] 文件浏览交互检查（CDP 真点击：跳转 / 面包屑 / 403 / 新建 / 重命名 / 删除）
- [x] 本地环境预检脚本（`scripts/check-env.sh`，Python / 依赖 / node / adb）
- [x] `start.sh` / `dev.sh` 启动前自动做环境预检
- [x] `install-agent.sh` / `deploy_agent.py` 部署前检查远端 `python3`(≥3.10) 与 `adb`
- [x] 六步门禁一键跑完（`scripts/verify.sh`）
- [x] CI 流水线（`.github/workflows/ci.yml`：后端 pytest + e2e、前端 vitest + tsc/build、**渲染门禁**（真实浏览器逐页断言））
- [x] 请求 ID 日志追踪（后端 `X-Request-ID` 中间件，401 也带 ID）
- [x] API 可选鉴权（`API_AUTH_TOKEN` + Bearer；下载锚点走 `?token=`）
- [x] 前端全局 ErrorBoundary（渲染异常兜底页而不是白屏）
- [x] React / react-dom 版本锁定（防白屏回归）
- [x] 四个功能页满屏铺满 + 表格内部滚动（`useFillHeight` 扣除 antd 表头与分页高度，
      表格底边不被 `.table-fill` 裁掉；设置页卡片标题栏吸顶）

### 交付前实测记录（2026-11-11）

| 检查 | 手段 | 结果 |
|---|---|---|
| 后端 API 全链路 | 真实 uvicorn + 真实 HTTP（鉴权/请求ID/下载/增删改/设置/重复登记） | 16/16 |
| 鉴权矩阵 | 另起 `API_AUTH_TOKEN=...` 实例：无token→401、错token→401、Bearer 大小写不敏感、`?token=` 走下载、**CORS preflight 不被拦截** | 9/9 |
| 前端新功能 | 真实 Chrome（CDP）：路径写进 URL / 面包屑联动 / 刷新恢复 / 多选批量删除 / 行内下载 | 7/7 |
| 虚拟滚动 | 48 条目目录：DOM 只渲染 14 行，滚动窗口随滚动移动 | 通过 |
| 门禁 | `scripts/verify.sh` 六步 | 6/6 |

> **注意**：antd Table 开 `virtual` 后数据行是 `<div class="ant-table-row">` 而非 `<tr>`。
> 按标签名找行的检查脚本会静默失配（只匹配到表头），
> 必须按 `.ant-table-row` class 定位。

### 交付前实测记录（2026-11-12）

| 检查 | 手段 | 结果 |
|---|---|---|
| 环境自检 | `GET /api/v1/system/check` + 设置页真实浏览器渲染 | 通过 |
| 渲染门禁 | `scripts/render-check.sh` | 5 页 50 项断言全 PASS |
| 带设备渲染 | `backend/scripts/render_check_with_device.py` | 5 页 54 项断言全 PASS |
| 门禁 | `scripts/verify.sh` 六步 | 6/6 |

### 交付前实测记录（2026-11-13 · 四页满屏与表格高度）

| 检查 | 手段 | 结果 |
|---|---|---|
| 四页满屏 | headless Chrome：`.app-shell` 高度 == 视口高度、文档无纵向溢出 | 4/4 |
| 表格底边不被裁 | `.table-fill` 的 `scrollHeight == clientHeight`（表头+表体+分页不溢出容器） | 3/3 |
| `scroll.y` 计算 | 表头 + `scroll.y` + 分页（含上下 margin）== 容器高度 | 3/3 |
| 运行时出现的分页 | 注入 32px 分页条：`scroll.y` 732 → 684（扣除 32 + 上下 margin 16） | 通过 |
| 设置页标题栏吸顶 | 滚动 400px 后首张卡片头 `top` == 滚动容器 `top` | 通过 |
| 前端单测 | `cd frontend && npm test` | 26 passed |
| 构建 | `npm run build`（`tsc -b` + `vite build`） | 通过 |
| 渲染门禁 | `scripts/render-check.sh` | 5 页 50 项断言全 PASS |
| 文件浏览交互 | `scripts/file-browser-check.sh`（CDP 真点击，覆盖本次改过的文件浏览页） | 19 项断言全 PASS |
| 设备表精简 | 表头断言（无「错误」「Root」）+ 1440 屏无横向滚动（列宽 1760 → 1310 ≤ 1312）+ ⋮ 菜单交互（抽屉含错误信息 / 浏览文件跳转） | 全 PASS |

---

### 交付前实测记录（2026-11-16 · 表体撑满与页头换行）

| 检查 | 手段 | 结果 |
|---|---|---|
| `--fill-height` 与 `scroll.y` 同值 | vitest：`--fill-height == 513px`（600 − 39 表头 − 32 分页 − 16 margin），与 `scroll.y` 相等 | 26 passed |
| `minHeight` 兜底时同值 | vitest：容器 600 < `minHeight` 1000 时 `--fill-height == 1000px`，与兜底后的 `scroll.y` 相等 | 26 passed |
| 容器过小不写入 | vitest：预留高度吃掉空间（50 − 87 < 0）时 `--fill-height` 保持为空，表体按内容收缩 | 26 passed |
| 页头换行 | headless Chrome dump-dom：`/machines`、`/devices`、`/files`（设备选择页）页头各含 2 处 `flex-wrap: wrap`（外层 + 标题组） | 3/4 页通过（文件浏览设备页需在线设备，沙箱无设备；四页改动相同） |
| 前端单测 | `cd frontend && npm test` | 26 passed |
| 构建 | `npm run build`（`tsc -b` + `vite build`） | 通过 |
| 渲染门禁 | `scripts/render-check.sh` | 5 页断言全 PASS |

---

## 六½、平台设置（`/settings`，侧边栏第 4 项）

- [x] 设置项：设备列表刷新间隔（1–60 秒，前端轮询 + 页面文案联动）
- [x] 设置项：后台自动同步间隔（0 = 后台不周期探测，页面打开期间仍做恢复性同步；>0 周期执行设备发现）
- [x] 设置项：自动尝试 root（同步后对未 root 在线设备执行 `adb root`，生产设备拒绝仅记日志）
- [x] 环境自检：Python / 后端依赖 / asyncssh / adb / 数据目录写权限
- [x] 后端启动日志记录环境警告，不因可选依赖缺失阻止启动
- [x] `GET /api/v1/system/check` + 设置页「环境自检」卡片（含缺失项修复命令）
- [x] 设备页在本机 adb 不可用且无设备时给出告警和自检入口
- [x] 设置存库（KV 表，启动自动迁移建表），GET/PUT `/api/v1/settings`，保存即生效无需重启
- [x] 后台循环常驻 lifespan（异常自愈、停止时优雅取消）
- [x] 真机双向验证：开启后 10s 内自动提权（`auto root succeeded`），关闭后不再提权

## 七、待实现（未勾选）

### 高价值

- [x] 文件内容预览（文本 / 图片，2MB 上限；二进制提示下载）
- [ ] 文件内容编辑（文本文件）
- [x] 文件传输进度条与取消（上传 / 下载；超大文件下载降级为浏览器直接下载）
- [x] 搜索结果分批加载（200 条起，可逐步提高到 1000 条；仍会提示截断）
- [x] 多文件勾选批量下载（选中文件 / 目录打包为 zip，支持进度与取消）
- [ ] 文件夹拉取到服务端（`adb pull` 目录递归已在底层支持，UI 未暴露）

### 安全增强

- [ ] agent 传输加密（TLS；当前为明文 TCP + 认证）
- [ ] 平台自身登录 / 权限体系（用户明确排除，暂不做）

### 远期

- [ ] 设备截图 / 录屏
- [ ] APK 安装 / 卸载管理
- [ ] 多设备文件并传队列
- [ ] agent 心跳与自动重连（当前靠失败标记 + 5s 跳过）
