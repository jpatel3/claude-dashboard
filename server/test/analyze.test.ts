import { describe, it, expect } from 'vitest';
import { buildDigest } from '../src/analyze';
import { emptyMeta } from '../src/transcripts';

describe('buildDigest', () => {
  const s = {
    ...emptyMeta('abc-123', 'proj'),
    cwd: '/dev/data-exploration',
    title: 'Fix webpack build',
    startedAt: '2026-06-10T14:00:00',
    lastActivityAt: '2026-06-10T14:40:00',
    inputTokens: 100,
    outputTokens: 1000,
    model: 'claude-opus-4-7',
    toolCounts: { Read: 5, Bash: 2 },
  };

  it('includes one line per session with project, duration, tokens, top tools', () => {
    const digest = buildDigest([s], 14, new Date('2026-06-11T12:00:00'));
    expect(digest).toContain('data-exploration');
    expect(digest).toContain('Fix webpack build');
    expect(digest).toContain('40m');
    expect(digest).toContain('Read:5');
  });

  it('excludes sessions older than the window', () => {
    const old = { ...s, startedAt: '2026-01-01T10:00:00', lastActivityAt: '2026-01-01T11:00:00' };
    const digest = buildDigest([old], 14, new Date('2026-06-11T12:00:00'));
    expect(digest).not.toContain('Fix webpack build');
  });

  it('caps the digest at 200 sessions', () => {
    const many = Array.from({ length: 250 }, (_, i) => ({ ...s, sessionId: `s${i}` }));
    const digest = buildDigest(many, 14, new Date('2026-06-11T12:00:00'));
    expect(digest.split('\n').filter((l) => l.startsWith('- ')).length).toBeLessThanOrEqual(200);
  });

  it('skips sessions with malformed startedAt instead of crashing', () => {
    const bad = { ...s, startedAt: 'not-a-date', lastActivityAt: '2026-06-10T14:40:00' };
    const digest = buildDigest([bad], 14, new Date('2026-06-11T12:00:00'));
    expect(digest).toContain('(0 total');
  });
});
