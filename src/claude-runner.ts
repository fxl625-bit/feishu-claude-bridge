import { spawn as nodeSpawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { ClaudePermissionMode } from './types.js';

export type ClaudeJobKind = 'ask' | 'run';

export interface ClaudeRunRequest {
  kind: ClaudeJobKind;
  prompt: string;
  workspaceRoot: string;
  sessionId: string;
  resume: boolean;
  sessionCwd: string;
  timeoutMs?: number;
  model?: string;
  permissionMode?: ClaudePermissionMode;
}

export interface ClaudeRunResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  signal?: NodeJS.Signals | null;
}

interface SpawnedProcess {
  stdin?: NodeJS.WritableStream | null;
  stdout?: NodeJS.ReadableStream | null;
  stderr?: NodeJS.ReadableStream | null;
  kill(signal?: NodeJS.Signals | number): boolean;
  once(event: 'error', listener: (error: Error) => void): this;
  once(
    event: 'close',
    listener: (code: number | null, signal: NodeJS.Signals | null) => void,
  ): this;
}

type SpawnLike = (
  command: string,
  args: string[],
  options: {
    cwd: string;
    stdio: ['ignore', 'pipe', 'pipe'];
  },
) => SpawnedProcess;

export interface ClaudeRunnerOptions {
  spawn?: SpawnLike;
  command?: string;
}

export function createClaudeRunner(options: ClaudeRunnerOptions = {}) {
  const spawn = options.spawn ?? nodeSpawn;
  const command = options.command ?? resolveClaudeCommand();

  return {
    async run(job: ClaudeRunRequest): Promise<ClaudeRunResult> {
      return new Promise<ClaudeRunResult>((resolve, reject) => {
        const invocation = buildInvocation(command, job);
        const child = spawn(invocation.command, invocation.args, {
          cwd: job.sessionCwd,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        const stdoutChunks: Buffer[] = [];
        const stderrChunks: Buffer[] = [];
        let timedOut = false;
        let settled = false;

        child.stdout?.on('data', (chunk: string | Buffer) => {
          stdoutChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        child.stderr?.on('data', (chunk: string | Buffer) => {
          stderrChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });

        const timeout =
          job.timeoutMs === undefined
            ? undefined
            : setTimeout(() => {
                timedOut = true;
                child.kill('SIGTERM');
              }, job.timeoutMs);

        child.once('error', (error) => {
          clearTimer(timeout);
          if (!settled) {
            settled = true;
            reject(error);
          }
        });

        child.once('close', (code, signal) => {
          clearTimer(timeout);
          if (!settled) {
            settled = true;
            resolve({
              exitCode: code,
              stdout: Buffer.concat(stdoutChunks).toString('utf8'),
              stderr: Buffer.concat(stderrChunks).toString('utf8'),
              timedOut,
              signal,
            });
          }
        });
      });
    },
  };
}

export function resolveClaudeCommand(platform = process.platform, env = process.env): string {
  if (platform !== 'win32') {
    return 'claude';
  }

  const pathEntries = (env.PATH ?? '').split(';').filter(Boolean);
  for (const entry of pathEntries) {
    const cmdCandidate = path.join(entry, 'claude.cmd');
    if (existsSync(cmdCandidate)) {
      return cmdCandidate;
    }
  }

  return 'claude.cmd';
}

export function buildInvocation(
  command: string,
  job: ClaudeRunRequest,
  platform = process.platform,
): { command: string; args: string[] } {
  const args = buildArgs(job);

  if (platform !== 'win32') {
    return { command, args };
  }

  const escapedCommand = command.replace(/'/g, "''");
  const escapedArgs = args.map((value) => `'${value.replace(/'/g, "''")}'`).join(', ');
  const script = `& '${escapedCommand}' @(${escapedArgs})`;

  return {
    command: 'powershell.exe',
    args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
  };
}

function buildArgs(job: ClaudeRunRequest): string[] {
  const args: string[] = [];

  args.push('-p');

  if (job.resume) {
    args.push('-r', job.sessionId);
  } else {
    args.push('--session-id', job.sessionId);
  }

  if (job.model) {
    args.push('--model', job.model);
  }

  args.push('--permission-mode', permissionModeFor(job));

  if (job.workspaceRoot !== job.sessionCwd) {
    args.push('--add-dir', job.workspaceRoot);
  }

  args.push('--output-format', 'text');

  args.push(job.prompt);

  return args;
}

function permissionModeFor(job: ClaudeRunRequest): ClaudePermissionMode {
  if (job.kind === 'ask') {
    return 'auto';
  }

  return job.permissionMode ?? 'acceptEdits';
}

function clearTimer(timer: NodeJS.Timeout | undefined): void {
  if (timer) {
    clearTimeout(timer);
  }
}
