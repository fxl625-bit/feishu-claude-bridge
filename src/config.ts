import path from 'node:path';
import { z } from 'zod';
import type { AppConfig } from './types.js';

const DEFAULT_PERMISSION_MODE = 'acceptEdits';
const DEFAULT_TIMEOUT_MS = 15 * 60 * 1000;
const DEFAULT_PORT = 8788;

const permissionModeSchema = z.enum(['default', 'acceptEdits', 'auto', 'bypassPermissions', 'dontAsk', 'plan']);
const optionalTrimmedString = z.preprocess((value) => {
  if (typeof value !== 'string') {
    return value;
  }
  const trimmedValue = value.trim();
  return trimmedValue.length === 0 ? undefined : trimmedValue;
}, z.string().min(1).optional());

const envSchema = z.object({
  FEISHU_APP_ID: z.string().trim().min(1, 'FEISHU_APP_ID is required'),
  FEISHU_APP_SECRET: z.string().trim().min(1, 'FEISHU_APP_SECRET is required'),
  ALLOWED_OPEN_IDS: z.string().trim().min(1, 'ALLOWED_OPEN_IDS is required'),
  CLAUDE_WORKSPACE_ROOT: z.string().trim().min(1, 'CLAUDE_WORKSPACE_ROOT is required'),
  CLAUDE_SESSION_CWD: z.string().trim().min(1, 'CLAUDE_SESSION_CWD is required'),
  CLAUDE_MODEL: optionalTrimmedString,
  CLAUDE_PERMISSION_MODE: permissionModeSchema.default(DEFAULT_PERMISSION_MODE),
  CLAUDE_TIMEOUT_MS: z.coerce.number().int().positive().default(DEFAULT_TIMEOUT_MS),
  PORT: z.coerce.number().int().positive().default(DEFAULT_PORT),
});

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

function parseAllowedOpenIds(value: string): string[] {
  const allowedOpenIds = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  if (allowedOpenIds.length === 0) {
    throw new ConfigError('ALLOWED_OPEN_IDS must contain at least one open id');
  }

  return allowedOpenIds;
}

function validateWorkspaceRoot(value: string): string {
  if (!path.isAbsolute(value)) {
    throw new ConfigError('CLAUDE_WORKSPACE_ROOT must be an absolute path');
  }

  return value;
}

export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const parsedEnv = envSchema.safeParse(env);

  if (!parsedEnv.success) {
    const message = parsedEnv.error.issues.map((issue) => issue.message).join('; ');
    throw new ConfigError(message);
  }

  const values = parsedEnv.data;

  return {
    feishuAppId: values.FEISHU_APP_ID,
    feishuAppSecret: values.FEISHU_APP_SECRET,
    allowedOpenIds: parseAllowedOpenIds(values.ALLOWED_OPEN_IDS),
    claudeWorkspaceRoot: validateWorkspaceRoot(values.CLAUDE_WORKSPACE_ROOT),
    claudeSessionCwd: values.CLAUDE_SESSION_CWD,
    claudeModel: values.CLAUDE_MODEL,
    claudePermissionMode: values.CLAUDE_PERMISSION_MODE,
    claudeTimeoutMs: values.CLAUDE_TIMEOUT_MS,
    port: values.PORT,
  };
}
