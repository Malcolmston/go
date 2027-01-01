// /ask — the chat interface over the suite's own documentation.
import type { Metadata } from 'next';
import AskClient from './AskClient';
import { DocumentationAsk } from '../../src/components/DocumentationAsk';

import { pageMetadata } from '../seo';
import '../answers.css';

export const metadata: Metadata = pageMetadata({
  title: 'Ask about the libraries',
  description:
    'Find answers in the indexed documentation and exported symbols of the Go ports, with direct links to source documentation.',
  path: '/ask',
});

export default function Page() {
  return process.env.CHAT_MODEL?.trim() ? <AskClient /> : <DocumentationAsk />;
}
