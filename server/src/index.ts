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

// DNS-rebinding defense: only allow requests with a recognized Host header.
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
app.use((req, res, next) => {
  if (!ALLOWED_HOSTS.has(req.headers.host ?? '')) {
    res.status(403).json({ error: 'forbidden host' });
    return;
  }
  next();
});

// Wrap async route handlers so rejected promises are forwarded to error middleware.
const wrap = (fn: (req: express.Request, res: express.Response) => Promise<void>): express.RequestHandler =>
  (req, res, next) => { fn(req, res).catch(next); };

app.get('/api/active', wrap(async (_req, res) => {
  const sessions = await loadSessions(PROJECTS_ROOT);
  res.json(await getActiveSessions(sessions));
}));

app.get('/api/sessions', wrap(async (req, res) => {
  const days = Math.max(1, parseInt(String(req.query.days ?? '30'), 10) || 30);
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const sessions = await loadSessions(PROJECTS_ROOT);
  const recent = sessions
    .filter((s) => s.lastActivityAt && Date.parse(s.lastActivityAt) >= cutoff)
    .sort((a, b) => b.lastActivityAt!.localeCompare(a.lastActivityAt!));
  res.json(recent);
}));

app.get('/api/stats', wrap(async (req, res) => {
  const days = Math.max(1, parseInt(String(req.query.days ?? '30'), 10) || 30);
  const sessions = await loadSessions(PROJECTS_ROOT);
  res.json(computeStats(sessions, days));
}));

app.get('/api/analysis', wrap(async (_req, res) => {
  res.json(await readCachedAnalysis(DATA_DIR));
}));

let analysisInFlight = false;
app.post('/api/analyze', wrap(async (req, res) => {
  if (req.headers['x-claude-dashboard'] !== '1') {
    res.status(403).json({ error: 'missing x-claude-dashboard header' });
    return;
  }
  if (analysisInFlight) {
    res.status(409).json({ error: 'analysis already running' });
    return;
  }
  analysisInFlight = true;
  try {
    const sessions = await loadSessions(PROJECTS_ROOT);
    res.json(await runAnalysis(sessions, DATA_DIR));
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  } finally {
    analysisInFlight = false;
  }
}));

// Surface async route errors forwarded by wrap() as JSON instead of crashing.
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`claude-dashboard server on http://localhost:${PORT}`);
});
