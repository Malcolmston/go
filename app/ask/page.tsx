// /ask — the chat interface over the suite's own documentation.
import type { Metadata } from 'next';
import AskClient from './AskClient';
import { loadSecurity } from '../../api/_lib/security';

import { pageMetadata } from '../seo';
import '../answers.css';

export const metadata: Metadata = pageMetadata({
  title: 'Ask GoPorted',
  description:
    'Explore package graphs, compare Go libraries, find repositories and search API documentation and code examples in one conversation.',
  path: '/ask',
});

export default function Page() {
  // Only include public summary fields. Keep original notes and full reports on Security.
  const records = loadSecurity().findings.map(f => ({
    id: f.id, library: f.library, port: f.port, severity: f.severity, summary: f.summary,
    status: f.status, fixedIn: f.fixedIn, affectedVersions: f.affectedVersions, hasScopeNote: Boolean(f.scopeNote),
  }));
  return <AskClient aiEnabled={Boolean(process.env.CHAT_MODEL?.trim())} records={records} />;
}
