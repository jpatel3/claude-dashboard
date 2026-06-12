export interface SessionMeta {
  sessionId: string;
  projectDir: string; // encoded folder name under ~/.claude/projects
  cwd: string | null; // real working directory from events
  title: string | null; // first user message, first line, truncated
  customTitle: string | null; // custom name from /rename events
  gitBranch: string | null;
  model: string | null;
  startedAt: string | null; // ISO timestamp of first event
  lastActivityAt: string | null; // ISO timestamp of last event
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  toolCounts: Record<string, number>;
  eventCount: number;
}

export interface ActiveSession extends SessionMeta {
  pid: number | null;
  uptimeSeconds: number | null;
  detection: 'process' | 'recency';
}
