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
