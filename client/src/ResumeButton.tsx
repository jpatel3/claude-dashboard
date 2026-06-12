import { useState } from 'react';
import type { SessionMeta } from './types';
import { resumeCommand } from './api';

export default function ResumeButton({ session }: { session: SessionMeta }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(resumeCommand(session));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard API unavailable (non-HTTPS, denied permission)
    }
  }

  return <button aria-label={`Resume session ${session.sessionId}`} onClick={copy}>{copied ? 'Copied!' : 'Resume'}</button>;
}
