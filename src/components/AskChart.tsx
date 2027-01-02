import Link from 'next/link';
import { LIBS } from '../data';
import { maxStatsRows, statsSource, type CatalogStats } from '../askStats';
import { ecosystemOf, originColors } from '../libraryOrigins';
import { LibraryMark } from './LibraryMark';
import { EcosystemIcon } from './EcosystemIcon';
import styles from './AskChart.module.css';

const catalog = new Map(LIBS.map(lib => [lib.id, lib]));
const origins = new Set(LIBS.map(ecosystemOf));
const labels = { libraries: 'Libraries', packages: 'Packages', symbols: 'API symbols' };
const singular = { libraries: 'library', packages: 'package', symbols: 'API symbol' };
const format = (n: number) => n.toLocaleString('en-US');
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;

// Results also arrive through restored conversations. Only accept known
// catalog identities and coherent counts. Never take URLs or styles from chat.
function isChart(value: unknown): value is CatalogStats {
  if (!value || typeof value !== 'object') return false;
  const data = value as CatalogStats;
  if (data.source !== statsSource || !['libraries', 'packages', 'symbols'].includes(data.metric) ||
      !['library', 'ecosystem'].includes(data.groupBy) || (data.ecosystem !== undefined && !origins.has(data.ecosystem)) ||
      ![data.total, data.libraryCount, data.groupCount, data.missingCounts, data.unmatched].every(count) ||
      data.libraryCount + data.missingCounts > catalog.size || data.groupCount > data.libraryCount ||
      (data.groupBy === 'library' && data.groupCount !== data.libraryCount) ||
      (data.metric === 'libraries' && data.total !== data.libraryCount) ||
      !Array.isArray(data.rows) || (!data.rows.length && data.groupCount > 0) ||
      data.rows.length > Math.min(data.groupCount, maxStatsRows)) return false;
  let sum = 0;
  const seen = new Set<string>();
  for (const row of data.rows) {
    if (!row || !count(row.value) || seen.has(row.id)) return false;
    if (data.groupBy === 'library' ? !catalog.has(row.id) || row.label !== catalog.get(row.id)?.name
      : !origins.has(row.id) || row.label !== row.id) return false;
    seen.add(row.id);
    sum += row.value;
  }
  return data.rows.length === data.groupCount ? sum === data.total : sum <= data.total;
}

export function AskChart({ output }: { output: unknown }) {
  if (!isChart(output)) return null;
  const { metric, groupBy, ecosystem, rows, groupCount, total, libraryCount, missingCounts, unmatched } = output;
  if (!rows.length) return <p role="status">{missingCounts
    ? 'Counts for this selection are unavailable.' : 'No libraries match those filters.'}</p>;

  const byLibrary = groupBy === 'library';
  const title = labels[metric] + ' by ' + groupBy;
  const unit = total === 1 ? singular[metric] : metric === 'symbols' ? 'API symbols' : metric;
  const max = Math.max(1, ...rows.map(row => row.value));
  return (
    <figure className={styles.chart}>
      <figcaption>
        <strong>{title}</strong>
        <span>
          {ecosystem && ecosystem + ' · '}
          {rows.length < groupCount && 'Top ' + rows.length + ' of ' + groupCount + ' · '}
          {format(total)} {unit}
          {metric !== 'libraries' && ' across ' + libraryCount + (libraryCount === 1 ? ' library' : ' libraries')}
        </span>
      </figcaption>
      <table aria-label={title}>
        <thead>
          <tr><th scope="col">{byLibrary ? 'Library' : 'Ecosystem'}</th>
            <th scope="col">{labels[metric]}</th></tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const lib = byLibrary ? catalog.get(row.id) : undefined;
            const origin = lib ? ecosystemOf(lib) : row.id;
            return (
              <tr key={row.id}>
                <th scope="row">
                  {lib ? <Link prefetch={false} href={'/lib/' + lib.id}>
                    <LibraryMark id={lib.id} origin={origin} />{lib.name}
                  </Link> : <span><EcosystemIcon name={origin} />{origin}</span>}
                </th>
                <td>
                  <div className={styles.value}>
                    <div className={styles.track} aria-hidden="true">
                      <div style={{ width: (row.value / max * 100) + '%', backgroundColor: originColors[origin] }} />
                    </div>
                    {format(row.value)}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className={styles.caption}>
        <Link href="/explore"><i className="fa-solid fa-database" aria-hidden="true" /> {statsSource}</Link>
        {!!missingCounts && <span>Missing counts for {missingCounts} {missingCounts === 1 ? 'library' : 'libraries'}</span>}
        {!!unmatched && <span>Unmatched names · {unmatched}</span>}
      </div>
    </figure>
  );
}
