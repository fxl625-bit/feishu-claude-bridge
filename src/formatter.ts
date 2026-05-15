const MAX_MESSAGE_LENGTH = 480;

export interface CompletionMessageInput {
  id: string;
  status: string;
  summary: string;
  stdout?: string;
  stderr?: string;
}

export interface QueuedMessageInput {
  id: string;
  kind: string;
  prompt: string;
}

export interface StatusMessageInput {
  id: string;
  status: string;
  prompt: string;
  summary?: string;
}

export function formatCompletionMessage(task: CompletionMessageInput): string {
  if (task.status === 'completed') {
    return truncate(task.summary, MAX_MESSAGE_LENGTH);
  }

  const details = firstUsefulLine(task.stderr) ?? firstUsefulLine(task.stdout);
  if (details && details !== task.summary) {
    return truncate(`Task ${task.id} [failed]\n${task.summary}\n${details}`, MAX_MESSAGE_LENGTH);
  }

  return truncate(`Task ${task.id} [${task.status}]\n${task.summary}`, MAX_MESSAGE_LENGTH);
}

export function formatQueuedMessage(task: QueuedMessageInput): string {
  return truncate(`Queued ${task.kind} task ${task.id}`, MAX_MESSAGE_LENGTH);
}

export function formatStatusMessage(task: StatusMessageInput | undefined): string {
  if (!task) {
    return 'No matching tasks found.';
  }

  return truncate(
    `Task ${task.id} [${task.status}]\n${task.summary ?? task.prompt}`,
    MAX_MESSAGE_LENGTH,
  );
}

export function summarizeClaudeResult(input: {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}): string {
  if (input.timedOut) {
    return 'Claude Code timed out before completing the task.';
  }

  if (input.exitCode === 0) {
    const body = firstUsefulLine(input.stdout);
    if (body) return body;
    return 'Claude Code completed successfully.';
  }

  if (input.exitCode === null) {
    return firstUsefulLine(input.stderr) ?? 'Claude Code exited unexpectedly.';
  }

  return firstUsefulLine(input.stderr) ?? `Claude Code exited with code ${input.exitCode}.`;
}

function firstUsefulLine(value: string | undefined): string | undefined {
  return value
    ?.split(/\r?\n/u)
    .map((line) => line.trim())
    .find((line) => Boolean(line) && !isNoiseLine(line));
}

function isNoiseLine(line: string): boolean {
  return (
    line.startsWith('Claude Code v') ||
    line.startsWith('Model:') ||
    line.startsWith('Session:') ||
    line.startsWith('Working directory:') ||
    line.startsWith('Permission mode:') ||
    line.startsWith('╭') ||
    line.startsWith('╰') ||
    line.startsWith('│') ||
    line.startsWith('┌') ||
    line.startsWith('└') ||
    line.startsWith('├') ||
    line === '────' ||
    line.startsWith('tokens used') ||
    line.startsWith('⏺') ||
    line.startsWith('●') ||
    line.startsWith('○') ||
    line.startsWith('Read') ||
    line.startsWith('Read file') ||
    line.startsWith('Bash') ||
    line.startsWith('Running:') ||
    line.startsWith('Exit code') ||
    line.startsWith('user') ||
    line.startsWith('claude') ||
    line.startsWith('assistant')
  );
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 3)}...`;
}
