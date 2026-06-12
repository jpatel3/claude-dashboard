export interface SessionMeta {
  sessionId: string;
  projectDir: string;
  cwd: string | null;
  title: string | null;
  customTitle: string | null;
  gitBranch: string | null;
  model: string | null;
  startedAt: string | null;
  lastActivityAt: string | null;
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

export interface Stats {
  tokensByDay: { date: string; input: number; output: number }[];
  sessionsByDay: { date: string; count: number }[];
  hourHistogram: { hour: number; count: number }[];
  perProject: { project: string; sessions: number; inputTokens: number; outputTokens: number }[];
  toolUsage: { tool: string; count: number }[];
  durations: { bucket: string; count: number }[];
  totals: { sessions: number; inputTokens: number; outputTokens: number };
}

export interface AnalysisResult {
  markdown: string;
  generatedAt: string;
}
