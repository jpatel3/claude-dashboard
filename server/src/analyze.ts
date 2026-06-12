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
    .filter(
      (s) =>
        s.startedAt &&
        s.lastActivityAt &&
        Number.isFinite(Date.parse(s.startedAt)) &&
        Date.parse(s.lastActivityAt) >= cutoff,
    )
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
  await fsp.mkdir(dataDir, { recursive: true });
  let stdout: string;
  try {
    ({ stdout } = await execFileP('claude', ['-p', prompt], {
      timeout: ANALYZE_TIMEOUT_MS,
      maxBuffer: 10 * 1024 * 1024,
      cwd: dataDir,
    }));
  } catch (err) {
    const e = err as NodeJS.ErrnoException & { killed?: boolean; signal?: string };
    if (e.killed) throw new Error('analysis timed out after 3 minutes');
    if (e.code === 'ENOENT') throw new Error('claude CLI not found on PATH');
    throw new Error(`claude CLI failed (${e.code ?? e.signal ?? 'unknown'})`);
  }
  const result: AnalysisResult = { markdown: stdout.trim(), generatedAt: new Date().toISOString() };
  const target = path.join(dataDir, 'last-analysis.json');
  await fsp.writeFile(target + '.tmp', JSON.stringify(result, null, 2));
  await fsp.rename(target + '.tmp', target);
  return result;
}

export async function readCachedAnalysis(dataDir: string): Promise<AnalysisResult | null> {
  try {
    return JSON.parse(await fsp.readFile(path.join(dataDir, 'last-analysis.json'), 'utf8'));
  } catch {
    return null;
  }
}
