import { useEffect, useState } from 'react';
import type { ActiveSession, SessionMeta, Stats } from './types';
import { fetchActive, fetchSessions, fetchStats } from './api';
import ActiveSessions from './ActiveSessions';
import RecentSessions from './RecentSessions';
import Charts from './Charts';
import Insights from './Insights';

const ACTIVE_POLL_MS = 5000;
const DAYS = 30;

export default function App() {
  const [active, setActive] = useState<ActiveSession[]>([]);
  const [activeError, setActiveError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const a = await fetchActive();
        if (!stop) {
          setActive(a);
          setActiveError(null);
        }
      } catch (err) {
        if (!stop) setActiveError(err instanceof Error ? err.message : String(err));
      }
      if (!stop) timer = setTimeout(poll, ACTIVE_POLL_MS);
    }
    poll();
    return () => {
      stop = true;
      clearTimeout(timer);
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
      {stats && <Charts stats={stats} />}
      <Insights />
    </div>
  );
}
