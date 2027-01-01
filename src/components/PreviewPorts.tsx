import { PREVIEW_PORTS, previewSummary } from '../previewPorts';
import { SecH } from './SecH';

export function PreviewPorts() {
  return (
    <section aria-labelledby="incubating-ports">
      <SecH id="incubating-ports" style={{ marginTop: '3rem' }}>Incubating ports</SecH>
      <p className="muted">Four new Go modules in review. Each is tested against its pinned upstream release but is not yet published as a standalone module.</p>
      <div className="grid g3" style={{ marginTop: '1.2rem' }}>
        {PREVIEW_PORTS.map((port) => (
          <article className="card" key={port.id}>
            <h3>{port.name}</h3>
            <p className="muted">{port.description}</p>
            <p className="mono">{port.report.upstream}</p>
            <p>{previewSummary(port)}</p>
            <a className="pill b" href={`https://github.com/Malcolmston/go/tree/main/${port.id}`} target="_blank" rel="noopener">Source &amp; README</a>{' '}
            <a className="pill b" href={`https://github.com/Malcolmston/go/blob/main/${port.reportPath}`} target="_blank" rel="noopener">Parity report</a>
          </article>
        ))}
      </div>
      <p className="muted" style={{ marginTop: '1rem' }}>Counts reflect only the initial tested API scope. See each module's API deviations before migrating.</p>
    </section>
  );
}
