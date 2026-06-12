# Claude Sessions Dashboard — Design Spec

**Date:** 2026-06-11
**Status:** Approved (first version)

## Purpose

A local web dashboard for all Claude Code activity on this machine. It serves five goals:

1. **Monitor live sessions** — which Claude Code sessions are running right now, in which repo, working on what.
2. **Browse recent history** — review sessions across projects after they've ended.
3. **Track usage** — tokens, session counts, and durations per project over time.
4. **Resume quickly** — copy a ready-to-paste `claude --resume` command for any session.
5. **Find usage patterns** — computed charts plus on-demand LLM analysis that recommends how to use Claude Code more effectively.

## Form Factor

Local web app: a small Express API server plus a React/Vite frontend, started together with `npm run dev`. Browser UI polls for updates (no WebSockets). Lives as a standalone repo at `~/Development/claude-dashboard` (personal tooling, separate from other project repos).

## Architecture

```
claude-dashboard/
├── server/          # Express + TypeScript (tsx for dev)
│   ├── index.ts             # app setup + routes
│   ├── activeSessions.ts    # live process detection
│   ├── transcripts.ts       # JSONL discovery, parsing, incremental cache
│   ├── stats.ts             # aggregations for charts
│   └── analyze.ts           # headless `claude -p` usage analysis
├── client/          # Vite + React 18 + TypeScript
│   └── src/
│       ├── App.tsx
│       ├── ActiveSessions.tsx
│       ├── RecentSessions.tsx
│       ├── Charts.tsx       # Recharts visualizations
│       └── Insights.tsx     # LLM analysis panel
└── package.json     # npm workspaces; `npm run dev` runs both, Vite proxies /api
```

## Data Sources & Session Detection

- **Transcripts:** `~/.claude/projects/<encoded-cwd>/<session-id>.jsonl`. Each line is a JSON event carrying timestamps, token usage, model, cwd, and git branch; summary lines carry a session title. Malformed lines are skipped silently.
- **Active detection:** list `claude` processes via `ps`, resolve each process's working directory via `lsof -p <pid> -d cwd`, map that cwd to its encoded project folder, and treat the most recently modified JSONL there as the process's session. If `lsof` is unavailable or fails, fall back to a recency heuristic: any JSONL modified within the last 2 minutes counts as active.
- **Current task label:** the latest summary title in the JSONL, falling back to a snippet of the first user message.
- **Incremental caching:** JSONL files are append-only. The parser caches per-file aggregates keyed on (path, size) and parses only the appended tail on refresh. A full history scan runs once at server startup.

## API

| Endpoint | Returns |
|---|---|
| `GET /api/active` | Live sessions: project, session id, pid, uptime, last activity, task snippet |
| `GET /api/sessions?days=30` | Recent sessions: project, title, start/end, duration, tokens, model |
| `GET /api/stats?days=30` | Chart aggregates: tokens/day, sessions/day, hour-of-day histogram, per-project totals, tool-usage counts, duration distribution |
| `POST /api/analyze` | Runs `claude -p` headless over a compact digest of recent session metadata plus sampled transcripts; returns markdown recommendations. Result is cached to disk so the last analysis renders on reload. |

## UI

Single dark-theme page with four zones:

1. **Active sessions** (top; polls every 5 s): green status dot, project name, uptime, current task. Each row has a **Resume** button that copies `cd <dir> && claude --resume <session-id>` to the clipboard.
2. **Recent sessions** table: last 30 days, sortable, filterable by project, same resume affordance.
3. **Charts** (Recharts): tokens per day, sessions by hour of day, per-project token share, session-duration histogram.
4. **Insights** panel: renders the last LLM analysis as markdown, with an "Analyze my usage" button and spinner. Analysis is strictly on-demand (it takes on the order of a minute and consumes tokens).

## Error Handling

- Missing or unreadable project directories are skipped with a console warning; the dashboard degrades rather than crashes.
- If process detection fails (e.g., `lsof` blocked), the active panel shows "detection unavailable" and falls back to the recency heuristic.
- `POST /api/analyze` has a 3-minute timeout; errors surface inline in the Insights panel.
- Malformed JSONL lines are skipped.

## Testing

Light, matching the owner's conventions: vitest unit tests for the JSONL parser and stats aggregation only (the logic with real fiddliness). No UI tests in the first version.

## Out of Scope (first version)

- WebSocket/file-watcher push updates (5 s polling is sufficient).
- Launching a terminal directly from the resume button (clipboard copy only).
- Cross-machine aggregation; this reads only the local `~/.claude`.
- Scheduled/automatic LLM analysis (on-demand button only).
