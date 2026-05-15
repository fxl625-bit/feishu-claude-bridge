# Feishu-Claude Bridge

Windows 本地飞书到 Claude Code 的桥接服务。通过飞书机器人接收消息，调用本地 Claude Code CLI 执行，结果自动回传飞书。会话直接在 VS Code 扩展的会话列表中可见和续聊。

## 功能

- 飞书私聊消息触发 Claude Code 执行
- 支持 `/ask`（只读查询）和 `/run`（工作区写入）
- 飞书会话自动映射到 Claude Code 会话
- **会话在 VS Code / Claude Code 扩展中直接可见**
- 完整对话上下文保留，PC 端可无缝续聊
- 飞书侧会话管理：`/sessions`、`/history`、`/status`

## 架构

```
飞书消息 → 长连接(WS) → Bridge(Node.js) → claude CLI → 飞书回复
                                    ↓
                          Claude Code 会话(JSONL)
                                    ↓
                       VS Code 扩展会话列表可见
```

## 快速开始

### 1. 配置

```bash
cp .env.example .env.local
# 编辑 .env.local，填入飞书应用凭证和白名单
```

关键配置项：

| 变量 | 说明 |
|------|------|
| `FEISHU_APP_ID` | 飞书应用 App ID |
| `FEISHU_APP_SECRET` | 飞书应用 App Secret |
| `ALLOWED_OPEN_IDS` | 允许使用桥接的用户 Open ID（逗号分隔） |
| `CLAUDE_WORKSPACE_ROOT` | Claude Code 工作区根目录 |
| `CLAUDE_SESSION_CWD` | 会话可见性目录（设为 VS Code 工作区路径） |
| `CLAUDE_PERMISSION_MODE` | 权限模式（默认 `acceptEdits`） |

### 2. 编译与启动

```bash
npm install
npm run build
npm run service:start
```

健康检查：`http://127.0.0.1:8788/health`

### 3. 飞书端使用

| 命令 | 作用 |
|------|------|
| `/ask <prompt>` | 只读查询 |
| `/run <prompt>` | 工作区可写 |
| `/sessions` | 查看会话列表 |
| `/history [count]` | 查看对话历史 |
| `/status [task-id]` | 任务状态 |
| `/help` | 帮助 |

### 4. PC 端会话管理

```bash
scripts\sessions.cmd          # 列出会话
scripts\sessions.cmd resume 1 # 续接第 1 个会话
```

## 技术栈

- Node.js + TypeScript
- `@larksuiteoapi/node-sdk`（飞书长连接）
- Claude Code CLI（`claude -p`）
- zod（配置校验）

## 会话可见性

Bridge 通过从 VS Code 工作区目录运行 Claude Code 来实现会话在扩展中可见：

1. `CLAUDE_SESSION_CWD` 指向 VS Code 工作区目录
2. `--add-dir <workspace-root>` 保留文件访问权限
3. 会话自动存储在 Claude Code 的项目目录下，出现在会话选择器中

## 服务管理

```bash
npm run service:start   # 启动
npm run service:stop    # 停止
npm run service:status  # 状态检查
```

## 许可

MIT
