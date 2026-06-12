import type { ActiveSession, AnalysisResult, SessionMeta, Stats } from './types';

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `${res.status} ${res.statusText}`);
  }
  return (await res.json().catch(() => {
    throw new Error(`Invalid JSON from ${url}`);
  })) as T;
}

export const fetchActive = () => getJson<ActiveSession[]>('/api/active');
export const fetchSessions = (days: number) => getJson<SessionMeta[]>(`/api/sessions?days=${days}`);
export const fetchStats = (days: number) => getJson<Stats>(`/api/stats?days=${days}`);
export const fetchAnalysis = () => getJson<AnalysisResult | null>('/api/analysis');
export const triggerAnalysis = () =>
  getJson<AnalysisResult>('/api/analyze', { method: 'POST', headers: { 'x-claude-dashboard': '1' } });

export function displayTitle(s: SessionMeta): string | null {
  return s.customTitle ?? s.title;
}

export function projectLabel(s: SessionMeta): string {
  return s.cwd?.split('/').filter(Boolean).pop() || s.projectDir;
}

const shellQuote = (p: string) => `'${p.replace(/'/g, "'\\''")}'`;

export function resumeCommand(s: SessionMeta): string {
  return s.cwd
    ? `cd ${shellQuote(s.cwd)} && claude --resume ${s.sessionId}`
    : `claude --resume ${s.sessionId}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '—';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h ${Math.round((seconds % 3600) / 60)}m`;
}

export function formatTokens(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}
