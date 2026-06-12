import fsp from 'node:fs/promises';
import path from 'node:path';
import type { SessionMeta } from './types';

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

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
    toolCounts: Object.create(null),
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

  if (ev.type === 'user' && !ev.isSidechain && !ev.isMeta && !meta.title) {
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
      meta.inputTokens += num(u.input_tokens);
      meta.outputTokens += num(u.output_tokens);
      meta.cacheReadTokens += num(u.cache_read_input_tokens);
      meta.cacheCreationTokens += num(u.cache_creation_input_tokens);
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

interface CacheEntry {
  bytesParsed: number;
  meta: SessionMeta;
}

const cache = new Map<string, CacheEntry>();

export function clearTranscriptCache(): void {
  cache.clear();
}

export async function loadSessions(projectsRoot: string): Promise<SessionMeta[]> {
  let projectDirs: string[];
  try {
    projectDirs = await fsp.readdir(projectsRoot);
  } catch {
    console.warn(`transcripts: cannot read ${projectsRoot}`);
    return [];
  }
  const sessions: SessionMeta[] = [];
  for (const dir of projectDirs) {
    const dirPath = path.join(projectsRoot, dir);
    let files: string[];
    try {
      files = await fsp.readdir(dirPath);
    } catch {
      console.warn(`transcripts: skipping unreadable project dir ${dirPath}`);
      continue;
    }
    for (const file of files) {
      if (!file.endsWith('.jsonl')) continue;
      try {
        sessions.push(await loadSessionFile(path.join(dirPath, file), file.slice(0, -'.jsonl'.length), dir));
      } catch {
        console.warn(`transcripts: skipping unreadable transcript ${path.join(dirPath, file)}`);
      }
    }
  }
  return sessions;
}

async function loadSessionFile(filePath: string, sessionId: string, projectDir: string): Promise<SessionMeta> {
  const stat = await fsp.stat(filePath);
  const cached = cache.get(filePath);
  if (cached && cached.bytesParsed === stat.size) return cached.meta;

  // Files are append-only; if the file shrank (rotation/replacement), reparse from scratch.
  const start = cached && stat.size > cached.bytesParsed ? cached.bytesParsed : 0;
  const meta = start > 0 ? cached!.meta : emptyMeta(sessionId, projectDir);

  const fh = await fsp.open(filePath, 'r');
  let text: string;
  try {
    const buf = Buffer.alloc(stat.size - start);
    await fh.read(buf, 0, buf.length, start);
    text = buf.toString('utf8');
  } finally {
    await fh.close();
  }

  // Only consume complete lines; a trailing partial line (mid-write) is left for next refresh.
  const lastNewline = text.lastIndexOf('\n');
  const complete = lastNewline === -1 ? '' : text.slice(0, lastNewline + 1);
  for (const line of complete.split('\n')) feedLine(meta, line);

  cache.set(filePath, { bytesParsed: start + Buffer.byteLength(complete, 'utf8'), meta });
  return meta;
}
