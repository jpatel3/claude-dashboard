import { describe, it, expect } from 'vitest';
import { parseEtime, parsePs, parseLsofCwds } from '../src/activeSessions';

describe('parseEtime', () => {
  it('parses MM:SS', () => expect(parseEtime('03:04')).toBe(184));
  it('parses HH:MM:SS', () => expect(parseEtime('02:03:04')).toBe(7384));
  it('parses DD-HH:MM:SS', () => expect(parseEtime('1-02:03:04')).toBe(93784));
  it('returns null on garbage', () => expect(parseEtime('??')).toBeNull());
});

describe('parsePs', () => {
  const output = [
    '  123 03:04 /Users/example/.local/bin/claude',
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

describe('parseLsofCwds', () => {
  it('maps each pid to its cwd path', () => {
    const out = 'p123\nfcwd\nn/Users/a\np456\nfcwd\nn/Users/b\n';
    expect(parseLsofCwds(out)).toEqual(new Map([[123, '/Users/a'], [456, '/Users/b']]));
  });
  it('skips pids with no path line (exited mid-query)', () => {
    const out = 'p123\nfcwd\np456\nfcwd\nn/Users/b\n';
    expect(parseLsofCwds(out)).toEqual(new Map([[456, '/Users/b']]));
  });
  it('returns empty map for empty output', () => {
    expect(parseLsofCwds('')).toEqual(new Map());
  });
});
