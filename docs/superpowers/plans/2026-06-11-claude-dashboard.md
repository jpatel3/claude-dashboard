# Claude Sessions Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local web dashboard showing live Claude Code sessions, session history, usage charts, resume commands, and on-demand LLM usage analysis.

**Architecture:** npm-workspaces monorepo at `~/Development/claude-dashboard` with an Express+TypeScript API server (`server/`) that reads `~/.claude/projects/*/*.jsonl` transcripts and detects live `claude` processes, plus a Vite+React 18+TypeScript client (`client/`) that polls the API. Spec: `docs/superpowers/specs/2026-06-11-claude-dashboard-design.md`.

**Tech Stack:** Node 20, Express 4, tsx, vitest, React 18, Vite 5, Recharts, react-markdown.

**Format note (verified against real transcripts on this machine):** transcript events are one JSON object per line. Relevant shapes:
- Every event may carry `timestamp` (ISO), `cwd`, `gitBranch`, `sessionId`, `isSidechain`.
- `{"type":"user","message":{"role":"user","content":<string | block[]>}, ...}`
- `{"type":"assistant","message":{"model":"claude-...","content":[{"type":"tool_use","name":"Read",...},...],"usage":{"input_tokens":6,"output_tokens":200,"cache_read_input_tokens":0,"cache_creation_input_tokens":30820}}, ...}`
- There are NO `"type":"summary"` lines in current-version transcripts. Session title = first non-sidechain user message's first line, truncated to 100 chars.

---

### Task 1: Repo scaffolding

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `server/package.json`
- Create: `server/tsconfig.json`
- Create: `client/package.json` (placeholder; filled in Task 8)

- [ ] **Step 1: Create root `package.json`**

```json
{
  "name": "claude-dashboard",
  "private": true,
  "workspaces": ["server", "client"],
  "scripts": {
    "dev": "concurrently -n server,client -c blue,green \"npm run dev -w server\" \"npm run dev -w client\"",
    "test": "npm run test -w server"
  },
  "devDependencies": {
    "concurrently": "^9.0.0"
  }
}
```

- [ ] **Step 2: Create `.gitignore`**

```
node_modules/
dist/
server/data/
*.log
```

- [ ] **Step 3: Create `server/package.json`**

```json
{
  "name": "server",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "test": "vitest run"
  },
  "dependencies": {
    "express": "^4.21.0"
  },
  "devDependencies": {
    "@types/express": "^4.17.21",
    "@types/node": "^20.14.0",
    "tsx": "^4.19.0",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 4: Create `server/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "skipLibCheck": true,
    "types": ["node"],
    "noEmit": true
  },
  "include": ["src", "test"]
}
```

- [ ] **Step 5: Create placeholder `client/package.json`** (so `npm install` doesn't fail on the workspace; real deps land in Task 8)

```json
{
  "name": "client",
  "private": true
}
```

- [ ] **Step 6: Install and verify**

Run: `cd ~/Development/claude-dashboard && npm install`
Expected: completes without error; `node_modules/` exists.

- [ ] **Step 7: Commit**

```bash
git add package.json .gitignore server/package.json server/tsconfig.json client/package.json
git commit -m "chore: scaffold npm workspaces with server package"
```

---

### Task 2: Transcript line parser (`feedLine`)

**Files:**
- Create: `server/src/types.ts`
- Create: `server/src/transcripts.ts`
- Test: `server/test/transcripts.test.ts`

- [ ] **Step 1: Create `server/src/types.ts`**

```ts
export interface SessionMeta {
  sessionId: string;
  projectDir: string; // encoded folder name under ~/.claude/projects
  cwd: string | null; // real working directory from events
  title: string | null; // first user message, first line, truncated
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
```

- [ ] **Step 2: Write the failing tests**

`server/test/transcripts.test.ts`:

```ts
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

  it('handles array-form user content', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(
      meta,
      userLine({ message: { role: 'user', content: [{ type: 'text', text: 'array form prompt' }] } })
    );
    expect(meta.title).toBe('array form prompt');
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

  it('skips malformed and empty lines without throwing', () => {
    const meta = emptyMeta('abc', 'p');
    feedLine(meta, 'not json at all {');
    feedLine(meta, '');
    feedLine(meta, '   ');
    expect(meta.eventCount).toBe(0);
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test -w server`
Expected: FAIL — cannot resolve `../src/transcripts`.

- [ ] **Step 4: Implement `emptyMeta` and `feedLine`**

`server/src/transcripts.ts`:

```ts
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
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test -w server`
Expected: all `feedLine` tests PASS.

- [ ] **Step 6: Commit**

```bash
git add server/src/types.ts server/src/transcripts.ts server/test/transcripts.test.ts
git commit -m "feat: transcript line parser with token/tool/title extraction"
```

---

### Task 3: Session discovery with incremental cache (`loadSessions`)

**Files:**
- Modify: `server/src/transcripts.ts` (append)
- Test: `server/test/transcripts.test.ts` (append)

- [ ] **Step 1: Append failing tests to `server/test/transcripts.test.ts`**

Add imports at top of file: `import fs from 'node:fs';`, `import os from 'node:os';`, `import path from 'node:path';`, and add `loadSessions, clearTranscriptCache` to the existing `../src/transcripts` import. Then append:

```ts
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
});
```

(`userLine`/`assistantLine` are the helpers already defined in this test file.)

- [ ] **Step 2: Run tests to verify the new ones fail**

Run: `npm test -w server`
Expected: FAIL — `loadSessions` is not exported.

- [ ] **Step 3: Append implementation to `server/src/transcripts.ts`**

```ts
import fsp from 'node:fs/promises';
import path from 'node:path';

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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -w server`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/transcripts.ts server/test/transcripts.test.ts
git commit -m "feat: session discovery with incremental byte-offset cache"
```

---

### Task 4: Stats aggregation

**Files:**
- Create: `server/src/stats.ts`
- Test: `server/test/stats.test.ts`

- [ ] **Step 1: Write the failing tests**

`server/test/stats.test.ts`:

```ts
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
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -w server`
Expected: FAIL — cannot resolve `../src/stats`.

- [ ] **Step 3: Implement `server/src/stats.ts`**

```ts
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
    (s) => s.startedAt && s.lastActivityAt && Date.parse(s.lastActivityAt) >= cutoff
  );

  // Continuous day range so charts have no gaps.
  const dayKeys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    dayKeys.push(dateKey(new Date(now.getTime() - i * 24 * 60 * 60 * 1000)));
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -w server`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/stats.ts server/test/stats.test.ts
git commit -m "feat: stats aggregation for dashboard charts"
```

---

### Task 5: Active session detection

**Files:**
- Create: `server/src/activeSessions.ts`
- Test: `server/test/activeSessions.test.ts`

The `ps`/`lsof` parsers are pure functions and TDD'd; the process-spawning glue (`getActiveSessions`) is thin and verified manually in Task 7.

- [ ] **Step 1: Write the failing tests**

`server/test/activeSessions.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { parseEtime, parsePs, parseLsofCwd } from '../src/activeSessions';

describe('parseEtime', () => {
  it('parses MM:SS', () => expect(parseEtime('03:04')).toBe(184));
  it('parses HH:MM:SS', () => expect(parseEtime('02:03:04')).toBe(7384));
  it('parses DD-HH:MM:SS', () => expect(parseEtime('1-02:03:04')).toBe(93784));
  it('returns null on garbage', () => expect(parseEtime('??')).toBeNull());
});

describe('parsePs', () => {
  const output = [
    '  123 03:04 /Users/jpatel/.local/bin/claude',
    '  456 12:00 claude --resume abc',
    '  789 01:00 /usr/bin/grep claude',
    '  790 01:00 node /some/claude-dashboard/server.js',
    '',
  ].join('\n');

  it('keeps only processes whose executable is claude', () => {
    const procs = parsePs(output);
    expect(procs.map((p) => p.pid)).toEqual([123, 456]);
    expect(procs[0].uptimeSeconds).toBe(184);
  });
});

describe('parseLsofCwd', () => {
  it('extracts the n-prefixed path line', () => {
    expect(parseLsofCwd('p123\nfcwd\nn/Users/jpatel/Development\n')).toBe(
      '/Users/jpatel/Development'
    );
  });
  it('returns null when no path line exists', () => {
    expect(parseLsofCwd('p123\n')).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -w server`
Expected: FAIL — cannot resolve `../src/activeSessions`.

- [ ] **Step 3: Implement `server/src/activeSessions.ts`**

```ts
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { ActiveSession, SessionMeta } from './types';

const execFileP = promisify(execFile);

const RECENT_MS = 2 * 60 * 1000; // fallback heuristic window

export interface ClaudeProcess {
  pid: number;
  uptimeSeconds: number | null;
}

export function parseEtime(etime: string): number | null {
  // ps etime formats: MM:SS, HH:MM:SS, DD-HH:MM:SS
  const m = etime.trim().match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/);
  if (!m) return null;
  const [, dd, hh, mm, ss] = m;
  return (
    (dd ? parseInt(dd, 10) * 86400 : 0) +
    (hh ? parseInt(hh, 10) * 3600 : 0) +
    parseInt(mm, 10) * 60 +
    parseInt(ss, 10)
  );
}

export function parsePs(output: string): ClaudeProcess[] {
  const procs: ClaudeProcess[] = [];
  for (const line of output.split('\n')) {
    const m = line.trim().match(/^(\d+)\s+(\S+)\s+(.*)$/);
    if (!m) continue;
    const [, pid, etime, command] = m;
    // Executable itself must be `claude` (bare or path-suffixed), not an argument.
    const exe = command.split(/\s+/)[0];
    if (exe !== 'claude' && !exe.endsWith('/claude')) continue;
    procs.push({ pid: parseInt(pid, 10), uptimeSeconds: parseEtime(etime) });
  }
  return procs;
}

export function parseLsofCwd(output: string): string | null {
  for (const line of output.split('\n')) {
    if (line.startsWith('n')) return line.slice(1);
  }
  return null;
}

export async function getActiveSessions(sessions: SessionMeta[]): Promise<ActiveSession[]> {
  try {
    const { stdout } = await execFileP('ps', ['-axo', 'pid=,etime=,command=']);
    const procs = parsePs(stdout);
    const active = new Map<string, ActiveSession>();
    for (const proc of procs) {
      let cwd: string | null = null;
      try {
        const { stdout: lsofOut } = await execFileP('lsof', [
          '-a', '-p', String(proc.pid), '-d', 'cwd', '-Fn',
        ]);
        cwd = parseLsofCwd(lsofOut);
      } catch {
        continue; // lsof can fail for individual pids (permissions, exited)
      }
      if (!cwd) continue;
      const match = sessions
        .filter((s) => s.cwd === cwd && s.lastActivityAt)
        .sort((a, b) => b.lastActivityAt!.localeCompare(a.lastActivityAt!))[0];
      if (!match || active.has(match.sessionId)) continue;
      active.set(match.sessionId, {
        ...match,
        pid: proc.pid,
        uptimeSeconds: proc.uptimeSeconds,
        detection: 'process',
      });
    }
    return [...active.values()];
  } catch (err) {
    console.warn('activeSessions: process detection unavailable, using recency fallback', err);
    const cutoff = Date.now() - RECENT_MS;
    return sessions
      .filter((s) => s.lastActivityAt && Date.parse(s.lastActivityAt) > cutoff)
      .map((s) => ({ ...s, pid: null, uptimeSeconds: null, detection: 'recency' as const }));
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -w server`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/activeSessions.ts server/test/activeSessions.test.ts
git commit -m "feat: active session detection via ps/lsof with recency fallback"
```

---

### Task 6: LLM usage analysis

**Files:**
- Create: `server/src/analyze.ts`
- Test: `server/test/analyze.test.ts`

`buildDigest` is TDD'd; the `claude -p` runner is thin glue verified manually in Task 12.

- [ ] **Step 1: Write the failing tests**

`server/test/analyze.test.ts`:

```ts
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
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -w server`
Expected: FAIL — cannot resolve `../src/analyze`.

- [ ] **Step 3: Implement `server/src/analyze.ts`**

```ts
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { SessionMeta } from './types';
import { projectLabel } from './stats';

const execFileP = promisify(execFile);

const ANALYZE_TIMEOUT_MS = 3 * 60 * 1000;
const MAX_SESSIONS = 200;

export interface AnalysisResult {
  markdown: string;
  generatedAt: string;
}

export function buildDigest(sessions: SessionMeta[], days: number, now = new Date()): string {
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  const recent = sessions
    .filter((s) => s.startedAt && s.lastActivityAt && Date.parse(s.lastActivityAt) >= cutoff)
    .sort((a, b) => b.lastActivityAt!.localeCompare(a.lastActivityAt!))
    .slice(0, MAX_SESSIONS);

  const lines = recent.map((s) => {
    const start = new Date(s.startedAt!);
    const minutes = Math.round((Date.parse(s.lastActivityAt!) - start.getTime()) / 60000);
    const topTools = Object.entries(s.toolCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([t, c]) => `${t}:${c}`)
      .join(' ');
    return `- ${start.toISOString().slice(0, 16)} | ${projectLabel(s)} | ${minutes}m | in:${s.inputTokens} out:${s.outputTokens} | ${s.model ?? '?'} | ${topTools} | "${s.title ?? ''}"`;
  });

  return `Sessions from the last ${days} days (${recent.length} total, newest first):\n${lines.join('\n')}`;
}

function buildPrompt(digest: string): string {
  return [
    'You are analyzing my Claude Code usage logs to help me work more effectively.',
    'Below is a digest of my recent sessions (one line each: start time | project | duration | tokens | model | top tools | first prompt).',
    '',
    digest,
    '',
    'Produce a concise markdown report with exactly these sections:',
    '## Patterns — when/where/how I use Claude Code (peak hours, project mix, session shapes)',
    '## Inefficiencies — short repeated sessions, oversized contexts, retry loops, anything wasteful',
    '## Recommendations — 3-5 specific, actionable changes (skills to create, prompting habits, workflow tweaks)',
    'Base every claim on the digest data. Do not invent sessions.',
  ].join('\n');
}

export async function runAnalysis(sessions: SessionMeta[], dataDir: string): Promise<AnalysisResult> {
  const prompt = buildPrompt(buildDigest(sessions, 14));
  const { stdout } = await execFileP('claude', ['-p', prompt], {
    timeout: ANALYZE_TIMEOUT_MS,
    maxBuffer: 10 * 1024 * 1024,
  });
  const result: AnalysisResult = { markdown: stdout.trim(), generatedAt: new Date().toISOString() };
  await fsp.mkdir(dataDir, { recursive: true });
  await fsp.writeFile(path.join(dataDir, 'last-analysis.json'), JSON.stringify(result, null, 2));
  return result;
}

export async function readCachedAnalysis(dataDir: string): Promise<AnalysisResult | null> {
  try {
    return JSON.parse(await fsp.readFile(path.join(dataDir, 'last-analysis.json'), 'utf8'));
  } catch {
    return null;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -w server`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/analyze.ts server/test/analyze.test.ts
git commit -m "feat: usage digest builder and headless claude analysis runner"
```

---

### Task 7: Express API server

**Files:**
- Create: `server/src/index.ts`

- [ ] **Step 1: Implement `server/src/index.ts`**

```ts
import express from 'express';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSessions } from './transcripts';
import { computeStats } from './stats';
import { getActiveSessions } from './activeSessions';
import { runAnalysis, readCachedAnalysis } from './analyze';

const PORT = 3456;
const PROJECTS_ROOT = path.join(os.homedir(), '.claude', 'projects');
const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');

const app = express();

app.get('/api/active', async (_req, res) => {
  const sessions = await loadSessions(PROJECTS_ROOT);
  res.json(await getActiveSessions(sessions));
});

app.get('/api/sessions', async (req, res) => {
  const days = Math.max(1, parseInt(String(req.query.days ?? '30'), 10) || 30);
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const sessions = await loadSessions(PROJECTS_ROOT);
  const recent = sessions
    .filter((s) => s.lastActivityAt && Date.parse(s.lastActivityAt) >= cutoff)
    .sort((a, b) => b.lastActivityAt!.localeCompare(a.lastActivityAt!));
  res.json(recent);
});

app.get('/api/stats', async (req, res) => {
  const days = Math.max(1, parseInt(String(req.query.days ?? '30'), 10) || 30);
  const sessions = await loadSessions(PROJECTS_ROOT);
  res.json(computeStats(sessions, days));
});

app.get('/api/analysis', async (_req, res) => {
  res.json(await readCachedAnalysis(DATA_DIR));
});

let analysisInFlight = false;
app.post('/api/analyze', async (_req, res) => {
  if (analysisInFlight) {
    res.status(409).json({ error: 'analysis already running' });
    return;
  }
  analysisInFlight = true;
  try {
    const sessions = await loadSessions(PROJECTS_ROOT);
    res.json(await runAnalysis(sessions, DATA_DIR));
  } catch (err) {
    res.status(500).json({ error: String(err) });
  } finally {
    analysisInFlight = false;
  }
});

// Surface async route errors as JSON instead of crashing.
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`claude-dashboard server on http://localhost:${PORT}`);
});
```

- [ ] **Step 2: Start the server and verify endpoints manually**

Run: `npm run dev -w server` (leave running), then in another shell:

```bash
curl -s localhost:3456/api/active | head -c 500
curl -s "localhost:3456/api/sessions?days=7" | head -c 500
curl -s "localhost:3456/api/stats?days=7" | head -c 500
curl -s localhost:3456/api/analysis
```

Expected: `/api/active` returns a JSON array (this very session should appear, since you'll be running it from a `claude` process); `/api/sessions` returns recent sessions with titles and token counts; `/api/stats` returns the aggregate object; `/api/analysis` returns `null` (no cached analysis yet). No crashes in server logs.

- [ ] **Step 3: Run the full test suite**

Run: `npm test -w server`
Expected: all tests PASS.

- [ ] **Step 4: Commit**

```bash
git add server/src/index.ts
git commit -m "feat: express API with active/sessions/stats/analyze endpoints"
```

---

### Task 8: Client scaffold

**Files:**
- Modify: `client/package.json` (replace placeholder)
- Create: `client/tsconfig.json`
- Create: `client/vite.config.ts`
- Create: `client/index.html`
- Create: `client/src/main.tsx`
- Create: `client/src/types.ts`
- Create: `client/src/api.ts`
- Create: `client/src/App.tsx` (minimal shell; zones land in Tasks 9-11)
- Create: `client/src/styles.css`

- [ ] **Step 1: Replace `client/package.json`**

```json
{
  "name": "client",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-markdown": "^9.0.1",
    "recharts": "^2.13.0"
  },
  "devDependencies": {
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.0",
    "typescript": "^5.6.0",
    "vite": "^5.4.0"
  }
}
```

- [ ] **Step 2: Create `client/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Create `client/vite.config.ts`**

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:3456' },
  },
});
```

- [ ] **Step 4: Create `client/index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Claude Sessions</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 5: Create `client/src/types.ts`** (mirror of server response shapes)

```ts
export interface SessionMeta {
  sessionId: string;
  projectDir: string;
  cwd: string | null;
  title: string | null;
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
```

- [ ] **Step 6: Create `client/src/api.ts`**

```ts
import type { ActiveSession, AnalysisResult, SessionMeta, Stats } from './types';

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error ?? `${res.status} ${res.statusText}`);
  }
  return res.json();
}

export const fetchActive = () => getJson<ActiveSession[]>('/api/active');
export const fetchSessions = (days: number) => getJson<SessionMeta[]>(`/api/sessions?days=${days}`);
export const fetchStats = (days: number) => getJson<Stats>(`/api/stats?days=${days}`);
export const fetchAnalysis = () => getJson<AnalysisResult | null>('/api/analysis');
export const triggerAnalysis = () => getJson<AnalysisResult>('/api/analyze', { method: 'POST' });

export function projectLabel(s: SessionMeta): string {
  return s.cwd ? s.cwd.split('/').filter(Boolean).pop()! : s.projectDir;
}

export function resumeCommand(s: SessionMeta): string {
  return s.cwd ? `cd ${s.cwd} && claude --resume ${s.sessionId}` : `claude --resume ${s.sessionId}`;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${Math.floor(seconds / 3600)}h ${Math.round((seconds % 3600) / 60)}m`;
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}
```

- [ ] **Step 7: Create `client/src/main.tsx`**

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

- [ ] **Step 8: Create minimal `client/src/App.tsx`** (shell only; real zones in Tasks 9-11)

```tsx
export default function App() {
  return (
    <div className="app">
      <h1>Claude Sessions</h1>
    </div>
  );
}
```

- [ ] **Step 9: Create `client/src/styles.css`**

```css
:root {
  --bg: #16161e;
  --panel: #1f1f2b;
  --border: #32324a;
  --text: #d8d8e8;
  --muted: #8a8aa3;
  --accent: #7dc4a5;
  --green: #4ade80;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
}

.app { max-width: 1100px; margin: 0 auto; padding: 24px 16px 64px; }
.app h1 { font-size: 20px; margin: 0 0 16px; }

.panel {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 16px;
  margin-bottom: 16px;
}
.panel h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); margin: 0 0 12px; }

.session-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 4px;
  border-bottom: 1px solid var(--border);
}
.session-row:last-child { border-bottom: none; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green); flex: none; }
.dot.recency { background: #facc15; }
.session-project { font-weight: 600; min-width: 160px; }
.session-title { color: var(--muted); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.session-meta { color: var(--muted); font-size: 12px; flex: none; }

button {
  background: transparent;
  border: 1px solid var(--border);
  color: var(--accent);
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
}
button:hover { border-color: var(--accent); }
button:disabled { opacity: 0.5; cursor: default; }

table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); }
th { color: var(--muted); font-weight: 500; }
td.title-cell { max-width: 280px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

select {
  background: var(--panel);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 4px 8px;
}

.charts-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.chart-cell h3 { font-size: 12px; color: var(--muted); margin: 0 0 8px; font-weight: 500; }
@media (max-width: 800px) { .charts-grid { grid-template-columns: 1fr; } }

.insights-md { line-height: 1.55; font-size: 14px; }
.insights-md h2 { font-size: 15px; color: var(--accent); }
.empty { color: var(--muted); font-style: italic; padding: 8px 4px; }
.error { color: #f87171; font-size: 13px; }
```

- [ ] **Step 10: Install and verify both halves run**

Run: `cd ~/Development/claude-dashboard && npm install && npm run dev`
Expected: server logs `claude-dashboard server on http://localhost:3456`; Vite serves on `http://localhost:5173`; opening it shows the dark page with the "Claude Sessions" heading; `curl -s localhost:5173/api/stats?days=7 | head -c 200` returns JSON through the proxy.

- [ ] **Step 11: Commit**

```bash
git add client
git commit -m "feat: client scaffold with vite proxy, api helpers, dark theme"
```

---

### Task 9: Active + recent session components

**Files:**
- Create: `client/src/ResumeButton.tsx`
- Create: `client/src/ActiveSessions.tsx`
- Create: `client/src/RecentSessions.tsx`
- Modify: `client/src/App.tsx` (replace)

- [ ] **Step 1: Create `client/src/ResumeButton.tsx`**

```tsx
import { useState } from 'react';
import type { SessionMeta } from './types';
import { resumeCommand } from './api';

export default function ResumeButton({ session }: { session: SessionMeta }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(resumeCommand(session));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return <button onClick={copy}>{copied ? 'Copied!' : 'Resume'}</button>;
}
```

- [ ] **Step 2: Create `client/src/ActiveSessions.tsx`**

```tsx
import type { ActiveSession } from './types';
import { formatDuration, projectLabel } from './api';
import ResumeButton from './ResumeButton';

export default function ActiveSessions({
  sessions,
  error,
}: {
  sessions: ActiveSession[];
  error: string | null;
}) {
  return (
    <div className="panel">
      <h2>Active ({sessions.length})</h2>
      {error && <div className="error">detection unavailable: {error}</div>}
      {!error && sessions.length === 0 && <div className="empty">No active sessions</div>}
      {sessions.map((s) => (
        <div className="session-row" key={s.sessionId}>
          <span className={`dot${s.detection === 'recency' ? ' recency' : ''}`} />
          <span className="session-project">{projectLabel(s)}</span>
          <span className="session-title">{s.title ?? '(no prompt yet)'}</span>
          <span className="session-meta">
            {s.uptimeSeconds != null ? `up ${formatDuration(s.uptimeSeconds)}` : 'recent activity'}
            {s.gitBranch ? ` · ${s.gitBranch}` : ''}
          </span>
          <ResumeButton session={s} />
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 3: Create `client/src/RecentSessions.tsx`**

```tsx
import { useMemo, useState } from 'react';
import type { SessionMeta } from './types';
import { formatTokens, projectLabel } from './api';
import ResumeButton from './ResumeButton';

export default function RecentSessions({ sessions }: { sessions: SessionMeta[] }) {
  const [project, setProject] = useState<string>('all');

  const projects = useMemo(
    () => [...new Set(sessions.map(projectLabel))].sort(),
    [sessions]
  );
  const visible = project === 'all' ? sessions : sessions.filter((s) => projectLabel(s) === project);

  return (
    <div className="panel">
      <h2>
        Recent sessions{' '}
        <select value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="all">all projects</option>
          {projects.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      </h2>
      {visible.length === 0 && <div className="empty">No sessions in range</div>}
      {visible.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Last activity</th>
              <th>Project</th>
              <th>Title</th>
              <th>Duration</th>
              <th>Tokens out</th>
              <th>Model</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((s) => {
              const mins =
                s.startedAt && s.lastActivityAt
                  ? Math.round((Date.parse(s.lastActivityAt) - Date.parse(s.startedAt)) / 60000)
                  : null;
              return (
                <tr key={s.sessionId}>
                  <td>{s.lastActivityAt ? new Date(s.lastActivityAt).toLocaleString() : '—'}</td>
                  <td>{projectLabel(s)}</td>
                  <td className="title-cell" title={s.title ?? ''}>{s.title ?? '—'}</td>
                  <td>{mins != null ? `${mins}m` : '—'}</td>
                  <td>{formatTokens(s.outputTokens)}</td>
                  <td>{s.model?.replace('claude-', '') ?? '—'}</td>
                  <td><ResumeButton session={s} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Replace `client/src/App.tsx`**

```tsx
import { useEffect, useState } from 'react';
import type { ActiveSession, SessionMeta, Stats } from './types';
import { fetchActive, fetchSessions, fetchStats } from './api';
import ActiveSessions from './ActiveSessions';
import RecentSessions from './RecentSessions';

const ACTIVE_POLL_MS = 5000;
const DAYS = 30;

export default function App() {
  const [active, setActive] = useState<ActiveSession[]>([]);
  const [activeError, setActiveError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    let stop = false;
    async function poll() {
      try {
        const a = await fetchActive();
        if (!stop) {
          setActive(a);
          setActiveError(null);
        }
      } catch (err) {
        if (!stop) setActiveError(String(err));
      }
    }
    poll();
    const id = setInterval(poll, ACTIVE_POLL_MS);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    fetchSessions(DAYS).then(setSessions).catch(console.error);
    fetchStats(DAYS).then(setStats).catch(console.error);
  }, []);

  return (
    <div className="app">
      <h1>Claude Sessions</h1>
      <ActiveSessions sessions={active} error={activeError} />
      <RecentSessions sessions={sessions} />
      {/* Charts and Insights land in Tasks 10-11; `stats` is wired in Task 10 */}
    </div>
  );
}
```

Note: `stats` is intentionally unused until Task 10 — if `tsc` complains during a standalone build, that resolves in the next task; the dev server will run fine.

- [ ] **Step 5: Verify in the browser**

Run: `npm run dev` (if not already running), open `http://localhost:5173`.
Expected: Active panel lists this very session (green dot, project name, uptime); Recent sessions table shows the last 30 days with titles, durations, tokens; the project filter narrows rows; Resume copies `cd <dir> && claude --resume <id>` to the clipboard (paste somewhere to confirm).

- [ ] **Step 6: Commit**

```bash
git add client/src
git commit -m "feat: active and recent session panels with resume buttons"
```

---

### Task 10: Charts

**Files:**
- Create: `client/src/Charts.tsx`
- Modify: `client/src/App.tsx`

- [ ] **Step 1: Create `client/src/Charts.tsx`**

```tsx
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Stats } from './types';
import { formatTokens } from './api';

const COLORS = ['#7dc4a5', '#8ab4f8', '#f6ad55', '#f87171', '#c084fc', '#facc15', '#34d399', '#fb923c'];
const AXIS = { stroke: '#8a8aa3', fontSize: 11 };

export default function Charts({ stats }: { stats: Stats }) {
  return (
    <div className="panel">
      <h2>
        Usage — {stats.totals.sessions} sessions · {formatTokens(stats.totals.outputTokens)} tokens out
      </h2>
      <div className="charts-grid">
        <div className="chart-cell">
          <h3>Output tokens per day</h3>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={stats.tokensByDay}>
              <CartesianGrid stroke="#32324a" vertical={false} />
              <XAxis dataKey="date" tick={AXIS} tickFormatter={(d: string) => d.slice(5)} />
              <YAxis tick={AXIS} tickFormatter={(v: number) => formatTokens(v)} />
              <Tooltip contentStyle={{ background: '#1f1f2b', border: '1px solid #32324a' }} />
              <Bar dataKey="output" fill="#7dc4a5" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="chart-cell">
          <h3>Sessions by hour of day</h3>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={stats.hourHistogram}>
              <CartesianGrid stroke="#32324a" vertical={false} />
              <XAxis dataKey="hour" tick={AXIS} />
              <YAxis tick={AXIS} allowDecimals={false} />
              <Tooltip contentStyle={{ background: '#1f1f2b', border: '1px solid #32324a' }} />
              <Bar dataKey="count" fill="#8ab4f8" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="chart-cell">
          <h3>Output tokens by project</h3>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie
                data={stats.perProject.slice(0, 8)}
                dataKey="outputTokens"
                nameKey="project"
                innerRadius={40}
                outerRadius={70}
                label={(e) => e.project}
              >
                {stats.perProject.slice(0, 8).map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ background: '#1f1f2b', border: '1px solid #32324a' }}
                formatter={(v) => formatTokens(Number(v))}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="chart-cell">
          <h3>Session durations</h3>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={stats.durations}>
              <CartesianGrid stroke="#32324a" vertical={false} />
              <XAxis dataKey="bucket" tick={AXIS} />
              <YAxis tick={AXIS} allowDecimals={false} />
              <Tooltip contentStyle={{ background: '#1f1f2b', border: '1px solid #32324a' }} />
              <Bar dataKey="count" fill="#f6ad55" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Wire into `client/src/App.tsx`**

Add import: `import Charts from './Charts';` and replace the placeholder comment line with:

```tsx
      {stats && <Charts stats={stats} />}
```

- [ ] **Step 3: Verify in the browser**

Open `http://localhost:5173`.
Expected: four charts render with real data — tokens/day bars over the last 30 days, an hour-of-day histogram, a project donut, and duration buckets. Tooltips show formatted values.

- [ ] **Step 4: Commit**

```bash
git add client/src/Charts.tsx client/src/App.tsx
git commit -m "feat: usage charts (tokens/day, hours, projects, durations)"
```

---

### Task 11: Insights panel

**Files:**
- Create: `client/src/Insights.tsx`
- Modify: `client/src/App.tsx`

- [ ] **Step 1: Create `client/src/Insights.tsx`**

```tsx
import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import type { AnalysisResult } from './types';
import { fetchAnalysis, triggerAnalysis } from './api';

export default function Insights() {
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAnalysis().then(setAnalysis).catch(console.error);
  }, []);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      setAnalysis(await triggerAnalysis());
    } catch (err) {
      setError(String(err));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="panel">
      <h2>
        Insights{' '}
        <button onClick={run} disabled={running}>
          {running ? 'Analyzing… (takes a minute)' : 'Analyze my usage'}
        </button>
      </h2>
      {error && <div className="error">{error}</div>}
      {!analysis && !running && (
        <div className="empty">No analysis yet — click "Analyze my usage" (runs claude headless, uses tokens).</div>
      )}
      {analysis && (
        <>
          <div className="session-meta">Generated {new Date(analysis.generatedAt).toLocaleString()}</div>
          <div className="insights-md">
            <ReactMarkdown>{analysis.markdown}</ReactMarkdown>
          </div>
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Wire into `client/src/App.tsx`**

Add import: `import Insights from './Insights';` and add below the Charts line:

```tsx
      <Insights />
```

- [ ] **Step 3: Verify in the browser**

Open `http://localhost:5173`.
Expected: Insights panel shows the empty state. Click "Analyze my usage" — button shows the running state, and after ~1-2 minutes a markdown report renders with Patterns / Inefficiencies / Recommendations sections. Reload the page — the report persists (served from `server/data/last-analysis.json`).

- [ ] **Step 4: Commit**

```bash
git add client/src/Insights.tsx client/src/App.tsx
git commit -m "feat: on-demand LLM usage analysis panel"
```

---

### Task 12: README + final verification

**Files:**
- Create: `README.md`

- [ ] **Step 1: Create `README.md`**

```markdown
# claude-dashboard

Local dashboard for Claude Code sessions on this machine: live session monitoring, history, usage charts, one-click resume commands, and on-demand LLM usage analysis.

## Run

    npm install
    npm run dev

Open http://localhost:5173. API server runs on :3456.

## How it works

- Reads transcripts from `~/.claude/projects/*/*.jsonl` (incremental, append-only parsing).
- Detects live sessions by matching `claude` processes (`ps` + `lsof` cwd) to transcript directories; falls back to "modified in last 2 minutes" if process detection is unavailable.
- "Analyze my usage" runs `claude -p` headless over a digest of the last 14 days and caches the report to `server/data/last-analysis.json`.

## Test

    npm test

Spec: `docs/superpowers/specs/2026-06-11-claude-dashboard-design.md`
```

- [ ] **Step 2: Full verification pass**

Run: `npm test -w server`
Expected: all tests PASS.

Run: `npm run dev`, open `http://localhost:5173`, and confirm against the spec:
1. Active panel shows this session with green dot, uptime, title. ✓/✗
2. Recent sessions table populated, filterable, resume copies a working command (paste in a terminal and confirm Claude resumes). ✓/✗
3. All four charts render with plausible data. ✓/✗
4. Insights shows the cached analysis from Task 11. ✓/✗

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: README with run/test instructions"
```
