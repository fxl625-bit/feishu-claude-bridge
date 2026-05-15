import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { CommandParseError, getCommandHelpText, parseCommand } from './commands.js';
import type { BridgeInboundMessage, BridgeReply } from './bridge.js';
import { formatCompletionMessage, formatQueuedMessage, formatStatusMessage, summarizeClaudeResult } from './formatter.js';
import type { ClaudeRunRequest, ClaudeRunResult } from './claude-runner.js';
import type { TaskRecord, TaskStore } from './task-store.js';
import type { SessionStore } from './session-store.js';
import type { AppConfig } from './types.js';

type TaskRuntimeConfig = Pick<
  AppConfig,
  'claudeWorkspaceRoot' | 'claudeSessionCwd' | 'claudeTimeoutMs' | 'claudeModel' | 'claudePermissionMode'
>;

type TaskRuntimeRunner = {
  run(request: ClaudeRunRequest): Promise<ClaudeRunResult>;
};

export interface TaskRuntimeDependencies {
  config: TaskRuntimeConfig;
  store: TaskStore;
  sessions: SessionStore;
  runner: TaskRuntimeRunner;
  sendReply: (reply: BridgeReply) => Promise<void>;
  conversationsDir: string;
  onError?: (error: unknown, context: { phase: 'parse' | 'queue' | 'status'; message: BridgeInboundMessage }) => void;
}

export function createTaskRuntime(deps: TaskRuntimeDependencies) {
  let queue = Promise.resolve();

  function schedule(operation: () => Promise<void>): Promise<void> {
    const next = queue.then(operation, operation);
    queue = next.catch(() => undefined);
    return next;
  }

  async function handleInboundMessage(message: BridgeInboundMessage): Promise<void> {
    let command;

    try {
      command = parseCommand(message.text);
    } catch (error) {
      if (error instanceof CommandParseError) {
        await deps.sendReply({
          chatId: message.chatId,
          text: getCommandHelpText(),
        });
        return;
      }

      deps.onError?.(error, { phase: 'parse', message });
      throw error;
    }

    switch (command.kind) {
      case 'help':
        await deps.sendReply({
          chatId: message.chatId,
          text: getCommandHelpText(),
        });
        return;
      case 'status': {
        const task = command.taskId
          ? await deps.store.get(command.taskId)
          : await deps.store.getLatestBySenderOpenId(message.senderOpenId);

        await deps.sendReply({
          chatId: message.chatId,
          text:
            task && task.senderOpenId === message.senderOpenId
              ? formatStatusMessage(task)
              : formatStatusMessage(undefined),
        });
        return;
      }
      case 'sessions': {
        const allSessions = await deps.sessions.list();
        if (allSessions.length === 0) {
          await deps.sendReply({ chatId: message.chatId, text: 'No sessions found.' });
          return;
        }
        const lines = allSessions.slice(0, 10).map((s, i) => {
          const shortId = s.sessionId.slice(0, 8);
          const time = new Date(s.updatedAt).toLocaleString('zh-CN', { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' });
          return `${i + 1}. ${shortId}... — ${time}`;
        });
        await deps.sendReply({ chatId: message.chatId, text: `Recent sessions:\n${lines.join('\n')}` });
        return;
      }
      case 'history': {
        const count = command.count ?? 5;
        const mdFile = path.join(deps.conversationsDir, `${message.chatId}.md`);
        let historyText: string;
        try {
          const content = await fs.readFile(mdFile, 'utf-8');
          const blocks = content.split(/^### /m).filter(Boolean);
          const recent = blocks.slice(-count);
          historyText = recent.map((b) => `### ${b.trim()}`).join('\n\n');
          if (!historyText.trim()) historyText = 'No history for this session.';
        } catch {
          historyText = 'No history for this session.';
        }
        await deps.sendReply({ chatId: message.chatId, text: historyText.slice(0, 2000) });
        return;
      }
      case 'ask':
      case 'run': {
        const task = await deps.store.create({
          chatId: message.chatId,
          senderOpenId: message.senderOpenId,
          kind: command.kind,
          prompt: command.prompt,
        });

        await appendConversationMd(deps.conversationsDir, message.chatId, {
          direction: 'inbound',
          source: 'feishu',
          text: command.prompt,
          timestamp: new Date().toISOString(),
        });

        void schedule(async () => {
          await executeTask(task);
        }).catch((error) => {
          deps.onError?.(error, { phase: 'queue', message });
        });

        return;
      }
    }
  }

  async function executeTask(task: TaskRecord): Promise<void> {
    await deps.store.update(task.id, { status: 'running' });

    const { session, isNew } = await deps.sessions.getOrCreate(task.chatId);

    try {
      const result = await deps.runner.run({
        kind: task.kind,
        prompt: task.prompt,
        workspaceRoot: deps.config.claudeWorkspaceRoot,
        sessionId: session.sessionId,
        resume: !isNew,
        sessionCwd: deps.config.claudeSessionCwd,
        timeoutMs: deps.config.claudeTimeoutMs,
        model: deps.config.claudeModel,
        permissionMode: deps.config.claudePermissionMode,
      });

      const status = result.exitCode === 0 && !result.timedOut ? 'completed' : 'failed';
      const summary = summarizeClaudeResult(result);
      const updatedTask = await deps.store.update(task.id, {
        status,
        summary,
        result,
      });

      const replyText = formatCompletionMessage({
        id: task.id,
        status,
        summary,
        stdout: updatedTask?.result?.stdout,
        stderr: updatedTask?.result?.stderr,
      });

      await appendConversationMd(deps.conversationsDir, task.chatId, {
        direction: 'outbound',
        source: 'claude',
        text: replyText,
        timestamp: new Date().toISOString(),
      });

      if (isNew) {
        await appendHistoryJsonl(deps.config.claudeWorkspaceRoot, session.sessionId, task.prompt);
        await appendSessionMeta(deps.config.claudeWorkspaceRoot, session.sessionId);
      }

      await deps.sendReply({
        chatId: task.chatId,
        text: replyText,
      });
    } catch (error) {
      const summary = error instanceof Error ? error.message : 'Claude Code execution failed.';

      await deps.store.update(task.id, {
        status: 'failed',
        summary,
      });

      await appendConversationMd(deps.conversationsDir, task.chatId, {
        direction: 'outbound',
        source: 'bridge',
        text: summary,
        timestamp: new Date().toISOString(),
      });

      await deps.sendReply({
        chatId: task.chatId,
        text: formatCompletionMessage({
          id: task.id,
          status: 'failed',
          summary,
        }),
      });
    }
  }

  return {
    handleInboundMessage,
    async idle() {
      await queue;
    },
  };
}

interface ConversationEntry {
  direction: 'inbound' | 'outbound';
  source: 'feishu' | 'claude' | 'bridge';
  text: string;
  timestamp: string;
}

async function appendConversationMd(dir: string, chatId: string, entry: ConversationEntry): Promise<void> {
  try {
    await fs.mkdir(dir, { recursive: true });
    const filePath = path.join(dir, `${chatId}.md`);
    const marker = entry.direction === 'inbound' ? '← Feishu' : '→ Claude';
    const line = `### ${marker} — ${entry.timestamp}\n\n${entry.text}\n\n`;
    await fs.appendFile(filePath, line, 'utf-8');
  } catch {
    // best-effort archival; never fail the task
  }
}

async function appendHistoryJsonl(workspaceRoot: string, sessionId: string, prompt: string): Promise<void> {
  try {
    const historyFile = path.join(os.homedir(), '.claude', 'history.jsonl');
    const entry = JSON.stringify({
      display: prompt.length > 100 ? prompt.slice(0, 97) + '...' : prompt,
      pastedContents: {},
      timestamp: Date.now(),
      project: workspaceRoot,
      sessionId,
    });
    await fs.appendFile(historyFile, entry + '\n', 'utf-8');
  } catch {
    // best-effort; never fail the task
  }
}

async function appendSessionMeta(workspaceRoot: string, sessionId: string): Promise<void> {
  try {
    const pid = process.pid;
    const metaFile = path.join(os.homedir(), '.claude', 'sessions', `${pid}.json`);
    const meta = JSON.stringify({
      pid,
      sessionId,
      cwd: workspaceRoot,
      startedAt: Date.now(),
      version: '2.1.141',
      peerProtocol: 1,
      kind: 'interactive',
      entrypoint: 'claude-vscode',
    });
    await fs.mkdir(path.dirname(metaFile), { recursive: true });
    await fs.writeFile(metaFile, meta, 'utf-8');
  } catch {
    // best-effort; never fail the task
  }
}
