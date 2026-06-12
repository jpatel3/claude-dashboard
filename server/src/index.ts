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
