import { describe, it, expect } from 'vitest';
import { emptyMeta, feedLine } from '../src/transcripts';

function userLine(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    type: 'user',
    message: { role: 'user', content: 'Fix the webpack build error\nMore detail here' },
    timestamp: '2026-06-10T22:43:50.283Z',
    cwd: '/Users/jpatel/Development/data-exploration',
    gitBranch: 'dev-fix',
    sessionId: 'abc',
    ...overrides,
  });
}

function assistantLine(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    type: 'assistant',
    timestamp: '2026-06-10T22:44:59.933Z',
    cwd: '/Users/jpatel/Development/data-exploration',
    message: {
      model: 'claude-opus-4-7',
      role: 'assistant',
      content: [
        { type: 'text', text: 'Looking into it' },
        { type: 'tool_use', id: 't1', name: 'Read', input: {} },
        { type: 'tool_use', id: 't2', name: 'Read', input: {} },
      ],
      usage: {
        input_tokens: 6,
        output_tokens: 200,
        cache_read_input_tokens: 50,
        cache_creation_input_tokens: 30820,
      },
    },
    ...overrides,
  });
}

describe('feedLine', () => {
  it('extracts title from first user message first line, truncated to 100 chars', () => {
    const meta = emptyMeta('abc', '-Users-jpatel-Development');
    feedLine(meta, userLine());
    expect(meta.title).toBe('Fix the webpack build error');
  });

  it('does not overwrite title with later user messages', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, userLine());
    feedLine(meta, userLine({ message: { role: 'user', content: 'second message' } }));
    expect(meta.title).toBe('Fix the webpack build error');
  });

  it('ignores sidechain user messages for title', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, userLine({ isSidechain: true }));
    expect(meta.title).toBeNull();
  });

  it('ignores isMeta user messages for title', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, userLine({ isMeta: true }));
    feedLine(meta, userLine({ message: { role: 'user', content: 'real prompt' } }));
    expect(meta.title).toBe('real prompt');
  });

  it('handles array-form user content', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(
      meta,
      userLine({ message: { role: 'user', content: [{ type: 'text', text: 'array form prompt' }] } })
    );
    expect(meta.title).toBe('array form prompt');
  });

  it('truncates long titles to 100 chars', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, userLine({ message: { role: 'user', content: 'x'.repeat(250) } }));
    expect(meta.title).toBe('x'.repeat(100));
  });

  it('tracks startedAt/lastActivityAt, cwd, gitBranch', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, userLine());
    feedLine(meta, assistantLine());
    expect(meta.startedAt).toBe('2026-06-10T22:43:50.283Z');
    expect(meta.lastActivityAt).toBe('2026-06-10T22:44:59.933Z');
    expect(meta.cwd).toBe('/Users/jpatel/Development/data-exploration');
    expect(meta.gitBranch).toBe('dev-fix');
  });

  it('accumulates token usage, model, and tool counts from assistant events', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, assistantLine());
    feedLine(meta, assistantLine());
    expect(meta.inputTokens).toBe(12);
    expect(meta.outputTokens).toBe(400);
    expect(meta.cacheReadTokens).toBe(100);
    expect(meta.cacheCreationTokens).toBe(61640);
    expect(meta.model).toBe('claude-opus-4-7');
    expect(meta.toolCounts).toEqual({ Read: 4 });
  });

  it('ignores non-numeric usage values instead of corrupting totals', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, assistantLine({ message: { role: 'assistant', usage: { input_tokens: '6', output_tokens: null } } }));
    feedLine(meta, assistantLine());
    expect(meta.inputTokens).toBe(6);
    expect(meta.outputTokens).toBe(200);
  });

  it('skips malformed and empty lines without throwing', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, 'not json at all {');
    feedLine(meta, '');
    feedLine(meta, '   ');
    expect(meta.eventCount).toBe(0);
  });
});
