import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Stats } from './types';
import { formatTokens } from './api';

const COLORS = ['#7dc4a5', '#8ab4f8', '#f6ad55', '#f87171', '#c084fc', '#facc15', '#34d399', '#fb923c'];
const AXIS = { stroke: '#8a8aa3', fontSize: 11 };

export default function Charts({ stats }: { stats: Stats }) {
  return (
    <div className="panel">
      <h2>
        Usage — {stats.totals.sessions} sessions · {formatTokens(stats.totals.outputTokens)} tokens out
      </h2>
      <div className="charts-grid">
        <div className="chart-cell">
          <h3>Output tokens per day</h3>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={stats.tokensByDay}>
              <CartesianGrid stroke="#32324a" vertical={false} />
              <XAxis dataKey="date" tick={AXIS} tickFormatter={(d: string) => d.slice(5)} interval={4} />
              <YAxis tick={AXIS} tickFormatter={(v: number) => formatTokens(v)} />
              <Tooltip contentStyle={{ background: '#1f1f2b', border: '1px solid #32324a' }} />
              <Bar dataKey="output" fill="#7dc4a5" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="chart-cell">
          <h3>Session starts by hour of day</h3>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={stats.hourHistogram}>
              <CartesianGrid stroke="#32324a" vertical={false} />
              <XAxis dataKey="hour" tick={AXIS} tickFormatter={(h: number) => (h % 6 === 0 ? String(h) : '')} />
              <YAxis tick={AXIS} allowDecimals={false} />
              <Tooltip contentStyle={{ background: '#1f1f2b', border: '1px solid #32324a' }} />
              <Bar dataKey="count" fill="#8ab4f8" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="chart-cell">
          <h3>Output tokens by project</h3>
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <Pie
                data={stats.perProject.slice(0, 8)}
                dataKey="outputTokens"
                nameKey="project"
                innerRadius={40}
                outerRadius={70}
              >
                {stats.perProject.slice(0, 8).map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ background: '#1f1f2b', border: '1px solid #32324a' }}
                formatter={(v) => formatTokens(Number(v))}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="chart-cell">
          <h3>Session durations</h3>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={stats.durations}>
              <CartesianGrid stroke="#32324a" vertical={false} />
              <XAxis dataKey="bucket" tick={AXIS} />
              <YAxis tick={AXIS} allowDecimals={false} />
              <Tooltip contentStyle={{ background: '#1f1f2b', border: '1px solid #32324a' }} />
              <Bar dataKey="count" fill="#f6ad55" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
