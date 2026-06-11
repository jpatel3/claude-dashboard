import type { SessionMeta } from './types';

export function emptyMeta(sessionId: string, projectDir: string): SessionMeta {
  return {
    sessionId,
    projectDir,
    cwd: null,
    title: null,
    gitBranch: null,
    model: null,
    startedAt: null,
    lastActivityAt: null,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    toolCounts: {},
    eventCount: 0,
  };
}

export function feedLine(meta: SessionMeta, line: string): void {
  const trimmed = line.trim();
  if (!trimmed) return;
  let ev: any;
  try {
    ev = JSON.parse(trimmed);
  } catch {
    return; // malformed line — skip silently per spec
  }
  if (typeof ev !== 'object' || ev === null) return;

  if (typeof ev.timestamp === 'string') {
    if (!meta.startedAt || ev.timestamp < meta.startedAt) meta.startedAt = ev.timestamp;
    if (!meta.lastActivityAt || ev.timestamp > meta.lastActivityAt) meta.lastActivityAt = ev.timestamp;
  }
  if (typeof ev.cwd === 'string') meta.cwd = ev.cwd;
  if (typeof ev.gitBranch === 'string' && ev.gitBranch) meta.gitBranch = ev.gitBranch;

  if (ev.type === 'user' && !ev.isSidechain && !meta.title) {
    const c = ev.message?.content;
    const text =
      typeof c === 'string'
        ? c
        : Array.isArray(c)
          ? (c.find((b: any) => b?.type === 'text')?.text ?? '')
          : '';
    const firstLine = text.split('\n')[0].trim();
    if (firstLine) meta.title = firstLine.slice(0, 100);
  }

  if (ev.type === 'assistant' && ev.message) {
    if (typeof ev.message.model === 'string') meta.model = ev.message.model;
    const u = ev.message.usage;
    if (u) {
      meta.inputTokens += u.input_tokens ?? 0;
      meta.outputTokens += u.output_tokens ?? 0;
      meta.cacheReadTokens += u.cache_read_input_tokens ?? 0;
      meta.cacheCreationTokens += u.cache_creation_input_tokens ?? 0;
    }
    if (Array.isArray(ev.message.content)) {
      for (const block of ev.message.content) {
        if (block?.type === 'tool_use' && typeof block.name === 'string') {
          meta.toolCounts[block.name] = (meta.toolCounts[block.name] ?? 0) + 1;
        }
      }
    }
  }

  meta.eventCount += 1;
}
