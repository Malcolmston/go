import Link from 'next/link';
import type { ParityCase, ParityLibrary } from '../../api/_lib/data';
import type { Lib } from '../data';
import { repoKey } from '../parityLookup';
import { pct, scoredDenominator } from './ParityData';
import { SecH } from './SecH';
import { LiveParityPanel } from './LiveParityPanel';

type Score = Pick<ParityLibrary, 'total' | 'match' | 'mismatch' | 'deviations' | 'parityPercent'> & {
  upstream: { raw: string };
  comparedTotal?: number;
};

export type ParityPanelData = Score & {
  example?: Pick<ParityCase, 'goFn' | 'deviation'>;
};

// Only the score and one short explanation travel with the library page.
// Case lists, symbol inventories and nested packages stay on the full report.
export function parityPanelData(report?: (Score & { cases?: ParityCase[] }) | null): ParityPanelData | null {
  if (!report) return null;
  const { upstream, total, match, mismatch, deviations, parityPercent, comparedTotal } = report;
  const example = deviations > 0 && report.cases?.find(row =>
    row.status === 'deviation' && row.deviation && row.deviation.length <= 300 && row.goFn.length <= 72,
  );
  return {
    upstream: { raw: upstream.raw }, total, match, mismatch, deviations, parityPercent, comparedTotal,
    ...(example ? { example: { goFn: example.goFn, deviation: example.deviation } } : {}),
  };
}

const count = (value: number) => value.toLocaleString('en-US');

export function ParityPanel({ lib, report }: { lib: Lib; report?: ParityPanelData | null }) {
  const heading = <SecH id={`${lib.id}-parity`}>Upstream parity</SecH>;
  if (!report || report.total <= 0) {
    return (
      <div className="lib-parity">
        {heading}
        <LiveParityPanel library={repoKey(lib)} />
        <p>{lib.name} is not yet audited against an upstream test suite in this snapshot.
          A score will appear once both implementations have run the same cases.</p>
        <div className="lib-parity-links">
          <Link href="/parity#method">How parity is measured</Link>
          <a href={lib.inRepo ? 'https://github.com/malcolmston/go/actions' : `${lib.repo}/actions`}
            target="_blank" rel="noopener noreferrer">View CI runs ↗</a>
        </div>
      </div>
    );
  }

  const slug = encodeURIComponent(repoKey(lib));
  const path = `/parity/${slug}`;
  const { upstream, match, total, mismatch, deviations, parityPercent, comparedTotal, example } = report;
  const scored = scoredDenominator({ match, total, parityPercent, comparedTotal: comparedTotal ?? total - deviations });
  return (
    <div className="lib-parity">
      {heading}
      <LiveParityPanel library={repoKey(lib)} />
      <p>
        The recorded report shows that the Go port matched {upstream.raw ? <code>{upstream.raw}</code> : 'the original package'} in{' '}
        <strong>{count(match)} of {count(scored)}</strong> scored cases.
        {' '}The score covers only the behavior these cases exercise.
      </p>
      <dl className="lib-parity-metrics">
        <div><dt>measured parity</dt><dd>{pct(parityPercent, scored)}</dd></div>
        <div><dt>cases asked of both</dt><dd>{count(total)}</dd></div>
        <div><dt>mismatches</dt><dd>{count(mismatch)}</dd></div>
        <div><dt>documented deviations</dt><dd>{count(deviations)}</dd></div>
      </dl>
      {deviations > 0 && (
        <p>
          {scored === total
            ? 'This run counts intentional differences as mismatches when calculating the score.'
            : 'This run leaves intentional differences out of the score.'}
        </p>
      )}
      {example && (
        <div className="lib-parity-example">
          <h4>Example of a documented difference</h4>
          {example.goFn && example.goFn !== '—' && <code>{example.goFn}</code>}
          <p>{example.deviation}</p>
        </div>
      )}
      <div className="lib-parity-links">
        <Link href={path}>Full parity report</Link>
        <Link href={`${path}#${slug}-cases`}>Test cases</Link>
        <Link href={`${path}#${slug}-symbols`}>API coverage</Link>
        <a href={`https://github.com/malcolmston/go/blob/main/parity/${slug}/parity.json`}
          target="_blank" rel="noopener noreferrer">Raw report ↗</a>
      </div>
    </div>
  );
}
