import { describe, it, expect } from 'vitest';
import { computeStats, projectLabel } from '../src/stats';
import { emptyMeta } from '../src/transcripts';
import type { SessionMeta } from '../src/types';

function session(overrides: Partial<SessionMeta>): SessionMeta {
  return { ...emptyMeta('s1', 'proj'), ...overrides };
}

const NOW = new Date('2026-06-11T12:00:00');

describe('projectLabel', () => {
  it('uses the basename of cwd when available', () => {
    expect(projectLabel(session({ cwd: '/Users/jpatel/Development/data-exploration' }))).toBe(
      'data-exploration'
    );
  });
  it('falls back to projectDir when cwd is null', () => {
    expect(projectLabel(session({ projectDir: '-Users-x-foo' }))).toBe('-Users-x-foo');
  });
});

describe('computeStats', () => {
  const a = session({
    sessionId: 'a',
    cwd: '/dev/alpha',
    startedAt: '2026-06-10T14:00:00',
    lastActivityAt: '2026-06-10T14:40:00',
    inputTokens: 100,
    outputTokens: 1000,
    toolCounts: { Read: 3, Bash: 1 },
  });
  const b = session({
    sessionId: 'b',
    cwd: '/dev/beta',
    startedAt: '2026-06-11T09:00:00',
    lastActivityAt: '2026-06-11T09:10:00',
    inputTokens: 50,
    outputTokens: 500,
    toolCounts: { Read: 2 },
  });
  const old = session({
    sessionId: 'old',
    cwd: '/dev/alpha',
    startedAt: '2026-01-01T10:00:00',
    lastActivityAt: '2026-01-01T11:00:00',
    outputTokens: 9999,
  });

  it('filters sessions outside the window and totals the rest', () => {
    const stats = computeStats([a, b, old], 7, NOW);
    expect(stats.totals.sessions).toBe(2);
    expect(stats.totals.inputTokens).toBe(150);
    expect(stats.totals.outputTokens).toBe(1500);
  });

  it('buckets tokens by day with continuous date range', () => {
    const stats = computeStats([a, b], 7, NOW);
    expect(stats.tokensByDay).toHaveLength(7);
    const jun10 = stats.tokensByDay.find((d) => d.date === '2026-06-10');
    expect(jun10).toEqual({ date: '2026-06-10', input: 100, output: 1000 });
  });

  it('builds a 24-bucket hour histogram from start hours', () => {
    const stats = computeStats([a, b], 7, NOW);
    expect(stats.hourHistogram).toHaveLength(24);
    expect(stats.hourHistogram[14].count).toBe(1);
    expect(stats.hourHistogram[9].count).toBe(1);
  });

  it('aggregates per project and per tool', () => {
    const stats = computeStats([a, b], 7, NOW);
    expect(stats.perProject).toEqual([
      { project: 'alpha', sessions: 1, inputTokens: 100, outputTokens: 1000 },
      { project: 'beta', sessions: 1, inputTokens: 50, outputTokens: 500 },
    ]);
    expect(stats.toolUsage).toEqual([
      { tool: 'Read', count: 5 },
      { tool: 'Bash', count: 1 },
    ]);
  });

  it('buckets session durations', () => {
    const stats = computeStats([a, b], 7, NOW);
    const byBucket = Object.fromEntries(stats.durations.map((d) => [d.bucket, d.count]));
    expect(byBucket['30-60m']).toBe(1); // a: 40 minutes
    expect(byBucket['5-15m']).toBe(1); // b: 10 minutes
  });

  it('skips sessions without timestamps', () => {
    const stats = computeStats([session({})], 7, NOW);
    expect(stats.totals.sessions).toBe(0);
  });

  it('skips sessions with malformed timestamps instead of crashing', () => {
    const bad = session({ startedAt: 'not-a-date', lastActivityAt: '2026-06-11T10:00:00' });
    const stats = computeStats([bad, b], 7, NOW);
    expect(stats.totals.sessions).toBe(1);
  });

  it('produces unique consecutive day keys across DST transitions', () => {
    // 2026-03-08 is the US spring-forward date; 23:30 the night after midnight edge
    const dstNow = new Date('2026-03-10T00:30:00');
    const stats = computeStats([], 7, dstNow);
    const dates = stats.tokensByDay.map((d) => d.date);
    expect(new Set(dates).size).toBe(7);
    expect(dates).toContain('2026-03-08');
  });

  it('excludes sessions started before the window so totals match day buckets', () => {
    const straddler = session({
      sessionId: 'straddler',
      cwd: '/dev/alpha',
      startedAt: '2026-05-01T10:00:00',
      lastActivityAt: '2026-06-11T10:00:00',
      outputTokens: 7777,
    });
    const stats = computeStats([straddler, b], 7, NOW);
    expect(stats.totals.sessions).toBe(1);
    const chartSum = stats.tokensByDay.reduce((sum, d) => sum + d.output, 0);
    expect(chartSum).toBe(stats.totals.outputTokens);
  });
});
