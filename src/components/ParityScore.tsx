import { caseScore } from './ParityData';
import '../../app/parity-score.css';

type Counts = { total: number; match: number; mismatch: number };
const count = (n: number) => n.toLocaleString('en-US');

// The ring, bars and printed percentages share the same denominator.
// Unscored cases stay outside the comparison and get a separate count.
export function ParityScore({ report }: { report: Counts }) {
  const score = caseScore(report);
  return (
    <section className="parity-overall" aria-label="Original vs Go">
      {score.compared > 0 && (
        <div className="comparison-ring">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="45" />
            <circle cx="50" cy="50" r="45" pathLength="100" strokeDasharray={score.value + ' 100'} />
          </svg>
          <strong>{score.label}</strong>
        </div>
      )}
      <div>
        <h2>Original vs Go</h2>
        <p>{score.compared > 0
          ? <><b>{count(report.match)} of {count(score.compared)}</b> comparable cases matched.</>
          : 'No comparable cases were recorded.'}</p>
        <div className="comparison-key">
          {score.compared > 0 && <span>{count(report.mismatch)} mismatch{report.mismatch === 1 ? '' : 'es'}</span>}
          <span>{count(score.unscored)} unscored</span>
        </div>
      </div>
    </section>
  );
}

export function ComparisonBar({ report }: { report: Counts }) {
  const score = caseScore(report);
  return (
    <div className="comparison-bar">
      <strong>{score.label}</strong>
      {score.compared > 0 && <>
        <span aria-hidden="true"><i style={{ width: score.value + '%' }} /></span>
        <small>{count(report.match)} / {count(score.compared)} matched</small>
      </>}
    </div>
  );
}
