import { useMemo, useState } from 'react';
import type { SessionMeta } from './types';
import { displayTitle, formatTokens, projectLabel } from './api';
import ResumeButton from './ResumeButton';

export default function RecentSessions({ sessions }: { sessions: SessionMeta[] }) {
  const [project, setProject] = useState<string>('all');

  const projects = useMemo(
    () => [...new Set(sessions.map(projectLabel))].sort(),
    [sessions]
  );
  const visible = project === 'all' ? sessions : sessions.filter((s) => projectLabel(s) === project);

  return (
    <div className="panel">
      <h2>
        Recent sessions{' '}
        <select aria-label="Filter by project" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="all">all projects</option>
          {projects.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      </h2>
      {visible.length === 0 && <div className="empty">No sessions in range</div>}
      {visible.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Last activity</th>
              <th>Project</th>
              <th>Title</th>
              <th>Duration</th>
              <th>Tokens out</th>
              <th>Model</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((s) => {
              const mins =
                s.startedAt && s.lastActivityAt
                  ? Math.round((Date.parse(s.lastActivityAt) - Date.parse(s.startedAt)) / 60000)
                  : null;
              return (
                <tr key={s.sessionId}>
                  <td>{s.lastActivityAt ? new Date(s.lastActivityAt).toLocaleString() : '—'}</td>
                  <td>{projectLabel(s)}</td>
                  <td className="title-cell" title={s.title ?? ''}>{displayTitle(s) ?? '—'}</td>
                  <td>{mins != null ? `${mins}m` : '—'}</td>
                  <td>{formatTokens(s.outputTokens)}</td>
                  <td>{s.model?.replace('claude-', '') ?? '—'}</td>
                  <td><ResumeButton session={s} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
