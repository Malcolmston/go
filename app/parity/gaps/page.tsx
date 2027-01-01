import type { Metadata } from 'next';
import audit from '../../../data/port-gap-audit.json';
import { pageMetadata } from '../../seo';
import { libRoute, loadParityData, paritySummaries } from '../load';
import GapDashboard, { type GapRow } from './GapDashboard';

export const metadata: Metadata = pageMetadata({
  title: 'API gap audit — Go library portfolio',
  description: 'Prioritized missing and untested upstream APIs across the Go ports, separately from measured case parity.',
  path: '/parity/gaps',
});

export default function Page() {
  const reports = new Map(paritySummaries().map(r => [r.slug,r]));
  const rows: GapRow[] = audit.libraries.map(r => {
    const report = reports.get(r.library);
    return {
      ...r,
      upstream: typeof r.upstream === 'string' ? r.upstream : r.upstream ? Array.from(new Set(Object.values(r.upstream))).join(' · ') : null,
      route: libRoute(r.library),
      current: report ? { match: report.match, total: report.total, mismatch: report.mismatch, deviations: report.deviations, module: report.goModule } : null,
    };
  });
  return <GapDashboard rows={rows} baseline={audit.baseline} generatedAt={loadParityData().generatedAt} />;
}
