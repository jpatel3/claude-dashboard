import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import type { AnalysisResult } from './types';
import { fetchAnalysis, triggerAnalysis } from './api';

export default function Insights() {
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAnalysis().then(setAnalysis).catch(console.error);
  }, []);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      setAnalysis(await triggerAnalysis());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="panel">
      <h2>
        Insights{' '}
        <button onClick={run} disabled={running}>
          {running ? 'Analyzing… (takes a minute)' : 'Analyze my usage'}
        </button>
      </h2>
      {error && <div className="error">{error}</div>}
      {!analysis && !running && (
        <div className="empty">No analysis yet — click "Analyze my usage" (runs claude headless, uses tokens).</div>
      )}
      {analysis && (
        <>
          <div className="session-meta">Generated {new Date(analysis.generatedAt).toLocaleString()}</div>
          <div className="insights-md">
            <ReactMarkdown>{analysis.markdown}</ReactMarkdown>
          </div>
        </>
      )}
    </div>
  );
}
