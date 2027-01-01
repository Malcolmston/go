import { claudeConfigured } from '../../src/claudeConfig';
// /ask — the chat interface over the suite's own documentation.
import type { Metadata } from 'next';
import AskClient from './AskClient';
import { loadSecurity } from '../../api/_lib/security';

import { pageMetadata } from '../seo';
import '../answers.css';

export const metadata: Metadata = pageMetadata({
  title: 'Ask GoPorted',
  description:
    'Ask a Go question, find an example or search the documentation for a package, type or function.',
  path: '/ask',
});

export default function Page() {
  // Only include public summary fields. Keep original notes and full reports on Security.
  const records = loadSecurity().findings.map(f => ({
    id: f.id, library: f.library, port: f.port, severity: f.severity, summary: f.summary,
    status: f.status, fixedIn: f.fixedIn, affectedVersions: f.affectedVersions, hasScopeNote: Boolean(f.scopeNote),
  }));
  return <AskClient aiEnabled={claudeConfigured()} records={records} />;
}
