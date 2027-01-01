import type { CSSProperties, MouseEvent } from 'react';
import type { Lib } from '../data';
import { parityFor, measuredParityFor } from '../parityLookup';
import { Html } from './Html';

export interface LibCardProps {
  lib: Lib;
  onOpen: (id: string) => void;
}

// A real link supports normal navigation, keyboard activation and opening in a new tab.
export function LibCard({ lib, onOpen }: LibCardProps) {
  const parity = parityFor(lib);
  const measured = measuredParityFor(lib);
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(lib.id);
  };
  return (
    <a
      className="card lib portal-library-card"
      href={`/lib/${encodeURIComponent(lib.id)}`}
      style={{ '--glow': lib.accent } as CSSProperties}
      aria-label={`${lib.name} — ${lib.tagline}`}
      onClick={open}
    >
      <div className="lib-card-top">
        <Html html={lib.icon} className="ico" />
        <div className="lib-card-meta"><span className="portal-source-label">{lib.source ?? "Node.js"}</span><span className="arrow" aria-hidden="true">↗</span></div>
      </div>
      <h3>{lib.name}</h3>
      <div className="mono pkg">{lib.pkg}</div>
      <p className="muted small" style={{ margin: '.7rem 0 .5rem' }}>{lib.tagline}</p>
      <div className="lib-tags">{lib.tags.slice(0, 3).map((t) => <span className="tag" key={t}>{t}</span>)}</div>
      {measured ? (
        <div className="portal-parity-label" title={`Measured against ${measured.upstream}: ${measured.match}/${measured.cases} matched, ${measured.deviations} declared deviations, ${measured.mismatch} unexpected mismatches`} >
          ● {measured.parityPercent}% compared parity · {measured.cases} cases
        </div>
      ) : parity && (
        <div
          className="portal-parity-label"
          title={`Measured against ${parity.upstreamPkg ?? parity.upstream}: ${parity.casesSynced} cases asked of both implementations, ${parity.gapsClosed} gaps closed`}
        >
          ● {parity.after} upstream parity
        </div>
      )}
    </a>
  );
}
