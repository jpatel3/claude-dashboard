import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { emptyMeta, feedLine, loadSessions, clearTranscriptCache } from '../src/transcripts';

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

  it('ignores slash-command invocations for title', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, userLine({ message: { role: 'user', content: '<command-name>/clear</command-name>' } }));
    feedLine(meta, userLine({ message: { role: 'user', content: 'real prompt' } }));
    expect(meta.title).toBe('real prompt');
  });

  it('skips malformed and empty lines without throwing', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, 'not json at all {');
    feedLine(meta, '');
    feedLine(meta, '   ');
    expect(meta.eventCount).toBe(0);
  });

  it('captures customTitle from custom-title events, last one wins', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, JSON.stringify({ type: 'custom-title', customTitle: 'first-name', sessionId: 'abc' }));
    feedLine(meta, JSON.stringify({ type: 'custom-title', customTitle: 'final-name', sessionId: 'abc' }));
    expect(meta.customTitle).toBe('final-name');
  });

  it('keeps customTitle null when absent and ignores empty names', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, userLine());
    feedLine(meta, JSON.stringify({ type: 'custom-title', customTitle: '   ', sessionId: 'abc' }));
    expect(meta.customTitle).toBeNull();
  });
});

describe('loadSessions', () => {
  function makeRoot(): string {
    return fs.mkdtempSync(path.join(os.tmpdir(), 'claude-dash-test-'));
  }

  it('discovers sessions across project dirs and skips non-jsonl files', async () => {
    clearTranscriptCache();
    const root = makeRoot();
    const proj = path.join(root, '-Users-jpatel-Development-foo');
    fs.mkdirSync(proj);
    fs.writeFileSync(path.join(proj, 'sess-1.jsonl'), userLine() + '\n');
    fs.writeFileSync(path.join(proj, 'notes.txt'), 'ignore me');
    const sessions = await loadSessions(root);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].sessionId).toBe('sess-1');
    expect(sessions[0].projectDir).toBe('-Users-jpatel-Development-foo');
    expect(sessions[0].title).toBe('Fix the webpack build error');
  });

  it('parses only the appended tail on second load', async () => {
    clearTranscriptCache();
    const root = makeRoot();
    const proj = path.join(root, 'proj');
    fs.mkdirSync(proj);
    const file = path.join(proj, 's.jsonl');
    fs.writeFileSync(file, assistantLine() + '\n');
    const first = await loadSessions(root);
    expect(first[0].outputTokens).toBe(200);
    fs.appendFileSync(file, assistantLine() + '\n');
    const second = await loadSessions(root);
    expect(second[0].outputTokens).toBe(400);
    expect(second[0].eventCount).toBe(2);
  });

  it('does not parse a trailing partial line until its newline arrives', async () => {
    clearTranscriptCache();
    const root = makeRoot();
    const proj = path.join(root, 'proj');
    fs.mkdirSync(proj);
    const file = path.join(proj, 's.jsonl');
    const full = assistantLine() + '\n';
    fs.writeFileSync(file, full + full.slice(0, 40)); // second line cut mid-write
    const first = await loadSessions(root);
    expect(first[0].eventCount).toBe(1);
    fs.appendFileSync(file, full.slice(40)); // rest of the line arrives
    const second = await loadSessions(root);
    expect(second[0].eventCount).toBe(2);
  });

  it('returns [] for a missing root instead of throwing', async () => {
    clearTranscriptCache();
    const sessions = await loadSessions('/nonexistent/path/xyz');
    expect(sessions).toEqual([]);
  });

  it('reparses from scratch when a file shrinks', async () => {
    clearTranscriptCache();
    const root = makeRoot();
    const proj = path.join(root, 'proj');
    fs.mkdirSync(proj);
    const file = path.join(proj, 's.jsonl');
    fs.writeFileSync(file, assistantLine() + '\n' + assistantLine() + '\n');
    const first = await loadSessions(root);
    expect(first[0].eventCount).toBe(2);
    fs.writeFileSync(file, assistantLine() + '\n'); // replaced with shorter content
    const second = await loadSessions(root);
    expect(second[0].eventCount).toBe(1);
  });

  it('returns copies so callers cannot corrupt the cache', async () => {
    clearTranscriptCache();
    const root = makeRoot();
    const proj = path.join(root, 'proj');
    fs.mkdirSync(proj);
    fs.writeFileSync(path.join(proj, 's.jsonl'), assistantLine() + '\n');
    const first = await loadSessions(root);
    first[0].outputTokens = 999999;
    first[0].toolCounts.Read = 999;
    const second = await loadSessions(root);
    expect(second[0].outputTokens).toBe(200);
    expect(second[0].toolCounts.Read).toBe(2);
  });

  it('parses appended data incrementally without re-reading the head', async () => {
    clearTranscriptCache();
    const root = makeRoot();
    const proj = path.join(root, 'proj');
    fs.mkdirSync(proj);
    const file = path.join(proj, 's.jsonl');
    const first = assistantLine() + '\n';
    fs.writeFileSync(file, first);
    await loadSessions(root);
    // Corrupt the head in place (same byte length) and append a new line.
    // The incremental path never re-reads the head, so the original event survives.
    const fd = fs.openSync(file, 'r+');
    fs.writeSync(fd, Buffer.from('x'.repeat(10)), 0, 10, 0);
    fs.closeSync(fd);
    fs.appendFileSync(file, assistantLine() + '\n');
    const sessions = await loadSessions(root);
    expect(sessions[0].eventCount).toBe(2); // full reparse would see corrupted head -> 1
  });

  it('does not double-count appended lines under concurrent calls', async () => {
    clearTranscriptCache();
    const root = makeRoot();
    const proj = path.join(root, 'proj');
    fs.mkdirSync(proj);
    const file = path.join(proj, 's.jsonl');
    fs.writeFileSync(file, assistantLine() + '\n');
    await loadSessions(root);
    fs.appendFileSync(file, assistantLine() + '\n');
    const [a, b] = await Promise.all([loadSessions(root), loadSessions(root)]);
    expect(a[0].eventCount).toBe(2);
    expect(b[0].eventCount).toBe(2);
    expect(b[0].outputTokens).toBe(400);
  });
});
