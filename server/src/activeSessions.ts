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

export function parseLsofCwds(output: string): Map<number, string> {
  const result = new Map<number, string>();
  let currentPid: number | null = null;
  for (const line of output.split('\n')) {
    if (line.startsWith('p')) {
      currentPid = parseInt(line.slice(1), 10);
    } else if (line.startsWith('n') && currentPid !== null) {
      result.set(currentPid, line.slice(1));
      currentPid = null;
    }
  }
  return result;
}

export async function getActiveSessions(sessions: SessionMeta[]): Promise<ActiveSession[]> {
  try {
    const { stdout } = await execFileP('ps', ['-axo', 'pid=,etime=,command='], { maxBuffer: 10 * 1024 * 1024 });
    const procs = parsePs(stdout);
    if (procs.length === 0) return [];

    const pids = procs.map((p) => p.pid);
    let lsofOut = '';
    try {
      ({ stdout: lsofOut } = await execFileP('lsof', ['-a', '-p', pids.join(','), '-d', 'cwd', '-Fn']));
    } catch (err) {
      lsofOut = String((err as any)?.stdout ?? '');
    }
    const cwdByPid = parseLsofCwds(lsofOut);

    // Precompute: most recent session per cwd
    const latestByCwd = new Map<string, SessionMeta>();
    for (const s of sessions) {
      if (!s.cwd || !s.lastActivityAt) continue;
      const existing = latestByCwd.get(s.cwd);
      if (!existing || s.lastActivityAt.localeCompare(existing.lastActivityAt!) > 0) {
        latestByCwd.set(s.cwd, s);
      }
    }

    const active = new Map<string, ActiveSession>();
    for (const proc of procs) {
      const cwd = cwdByPid.get(proc.pid);
      if (!cwd) continue;
      const match = latestByCwd.get(cwd);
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
