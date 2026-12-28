# 飞鸟助手 MCP 服务（基础版 MVP）

两个工具：`query_trains`（真实车次）、`query_destination`（目的地语义资料）。
数据取自本项目 `data/` 下已核实的静态 JSON；**车次不进知识库、不推算、不编造**。

## 文件

| 文件 | 作用 |
| --- | --- |
| `core.py` | 核心查询逻辑，纯 Python，可单独测试/移植 |
| `server.py` | FastMCP 服务层，暴露 3 个工具（含 list_cities） |
| `selftest.py` | 19 项自测，不依赖 MCP 框架 |
| `requirements.txt` | 依赖：mcp>=1.9.0 |

## 1. 本地自测（无需装 MCP 框架）

```bash
python mcp/selftest.py
```

应全部 PASS。这一步验证数据与逻辑正确，再去做联调。

## 2. 本地启动服务

```bash
pip install -r mcp/requirements.txt
python mcp/server.py
# 默认监听 http://0.0.0.0:8000/mcp
```

> 从项目根目录运行；脚本用相对自身路径定位 `data/`。若数据目录另放，
> 设环境变量 `DATA_DIR` 指向含四个 JSON 的目录，`PORT` 可改端口。

## 3. 部署到公网（AgentArts 需要可访问的 HTTP/HTTPS 地址）

选项一：云主机（华为云 ECS 等）
- 上传整个项目目录，安装依赖，用 `nohup`/systemd 常驻 `python mcp/server.py`。
- 安全组放通端口，配 Nginx 反代 + HTTPS 证书，域名指向 `/mcp`。

选项二：华为云函数计算 / Serverless（更省事，按调用计费）
- 把 `core.py` + `server.py` 打包，入口用 FastMCP 的 ASGI app 挂载到函数 HTTP 触发器。

任何方式最终需要拿到一个形如 `https://你的域名/mcp` 的地址填进 AgentArts。

## 4. 接入 AgentArts（基础版单智能体）

1. 智能体 → 工具 → 添加 MCP → 类型选 Steamable HTTP / SSE，填上面地址。
2. Tools 勾选：`query_trains`、`query_destination`、`list_cities`。
3. 单智能体工具数 ≤5，这里用了 3 个，符合基础版限制。
4. 在提示词里明确（见设计文档 §15.2）：车次只信 `query_trains` 返回值，查无记录答固定话术。

## 5. MCP 调试四问（对齐官方评测口径）

| 测试输入 | 期望 |
| --- | --- |
| “大同这周末怎么去、多少钱” | 触发 query_trains，返回表内车次 |
| “大同有什么好吃的” | 不触发车次工具；用知识库/query_destination |
| “帮我查下车次” | 先追问城市（信息不全） |
| “查下去大同的车和景点” | 同时选 query_trains + query_destination，不串错 |

## 6. 数据与口径提醒

- 车次表采集 2026-11-22，乘车日 11-27~29；`无` 表示该方案无符合车次，不等于城市无铁路。
- 时刻为分钟数，`core.hhmm()` 转 HH:MM，到达早于出发标注 `+1日`。
- 评分为编者主观判断，输出需显式说明。
- 本服务只读 JSON，不写文件；可安全重启。
