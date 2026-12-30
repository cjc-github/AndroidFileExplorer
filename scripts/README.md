# scripts 索引

所有脚本统一放在 `scripts/` 下；Windows 原生脚本使用说明见 [docs/WINDOWS-SCRIPTS.md](../docs/WINDOWS-SCRIPTS.md)。

## 启动与环境

| 脚本 | 用途 |
| --- | --- |
| `check-env.sh` / `check-env.bat` | 检查 Python、后端依赖、Node、adb 与数据目录 |
| `start.sh` / `start.bat` | 启动前后端（`start.sh` 前台运行且终端只打印前后端地址；`--backend <port> --frontend <port>` 可改端口，`start.sh stop` / `stop.bat` 停止） |
| `stop.bat` | Windows 停止脚本 |
| `dev.sh` / `dev.bat` | 开发模式启动（可只起 backend / frontend） |
| `setup.bat` | Windows 首次安装依赖 |

Unix 启动/验证脚本固定使用 `backend/.venv/bin/python`，并在子进程中隔离
`PYTHONPATH` / `PYTHONHOME` 等变量，不修改调用方 shell 的系统环境。
后端运行数据默认位于 `backend/data/`；启动日志与 PID 文件按服务分别写入
`backend/logs/` 与 `frontend/logs/`。

## 远程机器与 agent

| 脚本 | 用途 |
| --- | --- |
| `connect-remote-machine.sh` | 一键接入远程机器并登记到平台 |
| `install-agent.sh` | 一键停旧版、部署并启动设备侧 agent |

## 验证门禁

| 脚本 | 用途 |
| --- | --- |
| `verify.sh` | 完整验证门禁（后端测试 / e2e / 构建 / 渲染 / 交互） |
| `render-check.sh` | 真实浏览器逐页渲染检查 |
| `file-browser-check.sh` / `.mjs` | 文件浏览交互检查（CDP，零依赖） |

后端专项检查脚本位于 `backend/scripts/`，由后端虚拟环境从 `backend/` 目录运行。
