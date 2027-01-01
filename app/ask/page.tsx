// /ask — the chat interface over the suite's own documentation.
import type { Metadata } from 'next';
import AskClient from './AskClient';
import { DocumentationAsk } from '../../src/components/DocumentationAsk';

import { pageMetadata } from '../seo';
import '../answers.css';

export const metadata: Metadata = pageMetadata({
  title: 'Ask GoPorted',
  description:
    'Ask a Go question, find an example or search the documentation for a package, type or function.',
  path: '/ask',
});

export default function Page() {
  return process.env.CHAT_MODEL?.trim() ? <AskClient /> : <DocumentationAsk />;
}
