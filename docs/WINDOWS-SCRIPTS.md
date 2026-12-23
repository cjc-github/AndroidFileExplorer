# Windows 启动脚本使用说明

对应 `scripts/start.sh` / `dev.sh` / `check-env.sh` 的 Windows 原生版本，全部放在 `scripts/` 下，**不改动任何现有 Unix 脚本或工程源码**。

Windows 侧只有 `.bat`，**不依赖 PowerShell 脚本**：双击即可完成安装、自检、启动、停止。

## 快速开始

| 操作 | 命令 / 双击 | 说明 |
| --- | --- | --- |
| 首次安装 | 双击 `scripts\setup.bat` | 创建 `backend\.venv`、装后端依赖、装前端依赖、跑环境自检 |
| 环境自检 | 双击 `scripts\check-env.bat` | 检查 Python / 后端依赖 / Node / adb，输出 `[ok]`/`[warn]`/`[fail]` |
| 后台启动 | 双击 `scripts\start.bat` | 后端 `:8010` + 前端 `:10012`，日志在 `backend\logs\`、`frontend\logs\`，窗口可关 |
| 查看状态 | `scripts\start.bat status` | 显示 PID、端口监听、访问地址 |
| 停止服务 | 双击 `scripts\stop.bat` | 按 PID + 子进程树结束，并兜底清理残留 |
| 重启 | `scripts\start.bat restart` | 先停后起 |
| 前台开发 | 双击 `scripts\dev.bat` | 前后端各开一个前台窗口，窗口内 Ctrl+C 即停 |
| 仅起后端 | `scripts\dev.bat backend` | 跳过 Node 检查 |
| 仅起前端 | `scripts\dev.bat frontend` | — |
| 跟踪日志 | `scripts\start.bat -tail` | 持续刷新两个日志窗口，Ctrl+C 只退出查看、不停服务 |

> 首次安装会**依次尝试** `npm ci` 与 `npm install`：仓库的 `package-lock.json`
> 已补齐 `@esbuild/*` 各平台包，正常情况下 `npm ci` 即可成功；若本地 lock 与
> `package.json` 不同步导致 `npm ci` 报错，脚本会自动回退到 `npm install` 并继续。

### 安装前的两个前置保护

| 情况 | 脚本行为 |
| --- | --- |
| **服务正在运行**（8010 / 10012 被占用） | 直接中止并提示先执行 `scripts\stop.bat`。前端 dev server 会占用 `node_modules\@esbuild\win32-x64\esbuild.exe`，此时安装会失败于 `EPERM: unlink` |
| **`node_modules` 残留半成品** | 安装前先删除 `frontend\node_modules` 再装。Windows 上 npm 反复在同一目录操作会留下残缺目录，导致后续安装报 `ENOTEMPTY` / `TAR_ENTRY_ERROR` 并装出**不完整**的依赖树（`vite.js`、`esbuild.exe` 缺失，vitest 直接失败） |

安装完成后脚本会**校验关键文件**（`vite/bin/vite.js`、`@esbuild/win32-x64/esbuild.exe`、
`react/package.json`）是否就位；缺任一项即报错退出，不会把残缺环境交出去。

> 占用检查的端口与 `start.bat` 口径一致：默认 `8010` / `10012`，
> 若设置了 `SERVER_PORT` / `FRONTEND_PORT` 环境变量，守卫同样按新端口判断。
>
> 若 `node_modules` 删不掉（通常是被编辑器、杀毒软件或残留进程占用），
> 脚本会**中止并说明原因**，而不是继续装出残缺依赖。

## 访问地址

| 服务 | 地址 |
| --- | --- |
| 前端界面 | http://127.0.0.1:10012 |
| 后端 API | http://127.0.0.1:8010/api/v1 |
| API 文档 | http://127.0.0.1:8010/docs |

绑定 `0.0.0.0`，局域网内其他机器可用本机 IP 访问（记得放行 Windows 防火墙）。

## 与 Unix 脚本的对应关系

| Unix | Windows | 关键差异 |
| --- | --- | --- |
| `backend/.venv/bin/python` | `backend\.venv\Scripts\python.exe` | venv 目录名不同 |
| `nohup ... &` + `$!` | `start /min cmd /c` + `.pid` 文件 | Windows 无 `nohup` / `$!` |
| `pkill -f` | `taskkill /PID /T /F` + 端口占用进程名核对 | 按 PID 精确结束；兜底只清理**仍监听本项目端口**且进程名为 `node.exe` / `python.exe` / `pythonw.exe` 的进程，避免误杀 IDE 与宿主应用 |
| `/dev/tcp` 探端口 | `netstat -ano` + `findstr` | 轮询 500ms，最多 35 秒，不挂起 |
| `source nvm.sh && nvm use 22` | 直接用 PATH 里的 `node` / `npm.cmd` | Windows 无 nvm；要求 Node 20+ |
| `timeout 5 adb version` | 临时辅助 bat + 5 秒轮询等待 | 避免 adb 挂死 |
| `tail -30` | 批处理按行计数后输出末 N 行 | — |
| 直接调 `pip install` | 内置 pip 源三级回退 | 见下节 |

## 依赖安装的源回退

`setup.bat` 装 Python 依赖时按顺序尝试三个源，任一成功即停：

| 顺序 | 源 | 参数 |
| --- | --- | --- |
| 1 | 默认源 | 无额外参数 |
| 2 | 阿里云镜像 | `-i http://mirrors.aliyun.com/pypi/simple/ --trusted-host mirrors.aliyun.com` |
| 3 | 清华镜像 | `-i https://pypi.tuna.tsinghua.edu.cn/simple --trusted-host pypi.tuna.tsinghua.edu.cn` |

**为什么需要回退**：部分企业网络 / 代理会打断 pip 的 TLS 握手，报
`SSLError: EOF occurred in violation of protocol`（此时 `curl https://pypi.org` 却是通的，
因为 curl 走的是系统 TLS 栈）。脚本会打印每个源的尝试结果，失败自动换下一个，
三个源全失败才会报错退出。`pip install --upgrade pip` 失败**不会**中断安装流程。

> 排障提示：若日志里全是 `SSLError`，走 HTTP 镜像（回退源 2）通常即可解决；
> 脚本已内置该回退，无需手工指定 `-i`。

## 环境变量覆盖

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SERVER_PORT` | `8010` | 后端端口 |
| `FRONTEND_PORT` | `10012` | 前端端口 |
| `BIND_HOST` | `0.0.0.0` | 绑定地址 |
| `VENV_PY` | `<root>\backend\.venv\Scripts\python.exe` | 自定义 Python 路径 |
| `ADB_PATH` | `adb` | 本机 adb 可执行文件 |

> ⚠️ **端口一致性**：`frontend\vite.config.ts` 的 `/api` 代理读取 `AFE_BACKEND_PORT` /
> `SERVER_PORT`（默认 8010）；`start.bat` / `dev.bat` 会把后端端口透传给前端，无需手改代理目标。

## 环境前置

| 组件 | 要求 | 缺失表现 |
| --- | --- | --- |
| Python | 3.10+ | `setup.bat` 会创建 `backend\.venv` 并安装依赖 |
| Node.js | 20+ | 前端无法启动；`check-env.bat` 报 `[fail]` |
| adb | 可选 | 仅影响本机设备发现，远程机器仍可用；报 `[warn]` |
| asyncssh | 可选 | SSH 直连不可用，agent 接入不受影响；报 `[warn]` |

## 日志与 PID

```
backend\logs\
├── backend.log          # 后端 stdout
├── backend.err.log      # 后端 stderr（启动失败时先看这里）
└── backend.pid

frontend\logs\
├── frontend.log         # 前端 stdout
├── frontend.err.log     # 前端 stderr
└── frontend.pid
```

启动脚本会等待两个端口真正监听后才返回；失败时自动打印 `.err.log` 尾部 30 行。

## 编码说明

所有 `.bat` 开头都执行 `chcp 65001`，并在保存时使用 **UTF-8 无 BOM**。
`.bat` 本身不支持 BOM（会把首行 `@echo off` 变成非法命令），因此不要用会给
批处理加 BOM 的编辑器重存；中文提示依赖 `chcp 65001` 生效后的控制台代码页。
