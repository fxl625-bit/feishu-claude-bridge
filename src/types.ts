export interface AppMetadata {
  name: string;
  version: string;
}

export type CommandKind = 'ask' | 'run' | 'status' | 'help' | 'sessions' | 'history';

export interface AskCommand {
  kind: 'ask';
  prompt: string;
}

export interface RunCommand {
  kind: 'run';
  prompt: string;
}

export interface StatusCommand {
  kind: 'status';
  taskId?: string;
}

export interface HelpCommand {
  kind: 'help';
}

export interface SessionsCommand {
  kind: 'sessions';
}

export interface HistoryCommand {
  kind: 'history';
  count?: number;
}

export type BridgeCommand = AskCommand | RunCommand | StatusCommand | HelpCommand | SessionsCommand | HistoryCommand;

export interface AppConfig {
  feishuAppId: string;
  feishuAppSecret: string;
  allowedOpenIds: string[];
  claudeWorkspaceRoot: string;
  claudeSessionCwd: string;
  claudeModel?: string;
  claudePermissionMode: ClaudePermissionMode;
  claudeTimeoutMs: number;
  port: number;
}

export interface RuntimeSummaryInput {
  transport: 'long-connection';
  workspaceRoot: string;
}

export type ClaudePermissionMode = 'default' | 'acceptEdits' | 'auto' | 'bypassPermissions' | 'dontAsk' | 'plan';
