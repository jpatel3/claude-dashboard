import path from 'node:path';
import type { SessionMeta } from './types';

export interface Stats {
  tokensByDay: { date: string; input: number; output: number }[];
  sessionsByDay: { date: string; count: number }[];
  hourHistogram: { hour: number; count: number }[];
  perProject: { project: string; sessions: number; inputTokens: number; outputTokens: number }[];
  toolUsage: { tool: string; count: number }[];
  durations: { bucket: string; count: number }[];
  totals: { sessions: number; inputTokens: number; outputTokens: number };
}

export function projectLabel(s: SessionMeta): string {
  return s.cwd ? path.basename(s.cwd) : s.projectDir;
}

function dateKey(d: Date): string {
  return d.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
}

const DURATION_BUCKETS: { bucket: string; maxMinutes: number }[] = [
  { bucket: '<5m', maxMinutes: 5 },
  { bucket: '5-15m', maxMinutes: 15 },
  { bucket: '15-30m', maxMinutes: 30 },
  { bucket: '30-60m', maxMinutes: 60 },
  { bucket: '1-2h', maxMinutes: 120 },
  { bucket: '>2h', maxMinutes: Infinity },
];

export function computeStats(sessions: SessionMeta[], days: number, now = new Date()): Stats {
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  const recent = sessions.filter(
    (s) =>
      s.startedAt &&
      s.lastActivityAt &&
      Number.isFinite(Date.parse(s.lastActivityAt)) &&
      Date.parse(s.startedAt) >= cutoff
  );

  // Continuous day range so charts have no gaps.
  // Step by calendar days (not fixed 24h) to be DST-safe.
  const dayKeys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    dayKeys.push(dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)));
  }
  const tokensByDayMap = new Map(dayKeys.map((d) => [d, { input: 0, output: 0 }]));
  const sessionsByDayMap = new Map(dayKeys.map((d) => [d, 0]));

  const hourCounts = new Array(24).fill(0);
  const projects = new Map<string, { sessions: number; inputTokens: number; outputTokens: number }>();
  const tools = new Map<string, number>();
  const durationCounts = new Map(DURATION_BUCKETS.map((b) => [b.bucket, 0]));
  const totals = { sessions: 0, inputTokens: 0, outputTokens: 0 };

  for (const s of recent) {
    const start = new Date(s.startedAt!);
    const day = dateKey(start);
    const t = tokensByDayMap.get(day);
    if (t) {
      t.input += s.inputTokens;
      t.output += s.outputTokens;
    }
    if (sessionsByDayMap.has(day)) sessionsByDayMap.set(day, sessionsByDayMap.get(day)! + 1);

    hourCounts[start.getHours()] += 1;

    const label = projectLabel(s);
    const p = projects.get(label) ?? { sessions: 0, inputTokens: 0, outputTokens: 0 };
    p.sessions += 1;
    p.inputTokens += s.inputTokens;
    p.outputTokens += s.outputTokens;
    projects.set(label, p);

    for (const [tool, count] of Object.entries(s.toolCounts)) {
      tools.set(tool, (tools.get(tool) ?? 0) + count);
    }

    const minutes = (Date.parse(s.lastActivityAt!) - Date.parse(s.startedAt!)) / 60000;
    const bucket = DURATION_BUCKETS.find((b) => minutes < b.maxMinutes)!;
    durationCounts.set(bucket.bucket, durationCounts.get(bucket.bucket)! + 1);

    totals.sessions += 1;
    totals.inputTokens += s.inputTokens;
    totals.outputTokens += s.outputTokens;
  }

  return {
    tokensByDay: dayKeys.map((date) => ({ date, ...tokensByDayMap.get(date)! })),
    sessionsByDay: dayKeys.map((date) => ({ date, count: sessionsByDayMap.get(date)! })),
    hourHistogram: hourCounts.map((count, hour) => ({ hour, count })),
    perProject: [...projects.entries()]
      .map(([project, p]) => ({ project, ...p }))
      .sort((x, y) => y.outputTokens - x.outputTokens),
    toolUsage: [...tools.entries()]
      .map(([tool, count]) => ({ tool, count }))
      .sort((x, y) => y.count - x.count),
    durations: DURATION_BUCKETS.map((b) => ({ bucket: b.bucket, count: durationCounts.get(b.bucket)! })),
    totals,
  };
}
