import type { ActiveSession } from './types';
import { displayTitle, formatDuration, projectLabel } from './api';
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
      {!error && sessions.some((s) => s.detection === 'recency') && (
        <div className="error">process detection unavailable — showing recently active sessions</div>
      )}
      {!error && sessions.length === 0 && <div className="empty">No active sessions</div>}
      {sessions.map((s) => (
        <div className="session-row" key={s.sessionId}>
          <span className={`dot${s.detection === 'recency' ? ' recency' : ''}`} />
          <span className="session-project">{projectLabel(s)}</span>
          <span className="session-title" title={s.customTitle ? (s.title ?? '') : undefined}>
              {displayTitle(s) ?? '(no prompt yet)'}
            </span>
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
