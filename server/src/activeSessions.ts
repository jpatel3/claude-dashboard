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
