import { claudeConfigured } from '../../src/claudeConfig';
// /ai — how the ports were written with AI in the loop.
import type { Metadata } from 'next';
import { getParityFor } from '../../api/_lib/data';
import { AI } from '../../src/components/AI';
import { scoredDenominator } from '../../src/components/ParityData';
import { pageMetadata } from '../seo';
import '../answers.css';

export const metadata: Metadata = pageMetadata({
  title: 'How the ports were built with AI',
  description:
    'See how AI helps build the Go ports, how parity tests compare them to upstream packages and how to check the results.',
  path: '/ai',
});

export default function Page() {
  const report = getParityFor('decimal');
  const decimal = report?.cases.some(c => c.id === 'division-by-zero' && c.status === 'deviation')
    ? { upstream: report.upstream.raw, matched: report.match, scored: scoredDenominator(report) }
    : undefined;
  return <AI assistant={claudeConfigured()} decimal={decimal} />;
}
