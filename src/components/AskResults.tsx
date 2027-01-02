'use client';

import Link from 'next/link';
import { LIBS, type Lib } from '../data';
import { ecosystemOf } from '../libraryOrigins';
import { slug } from '../askIndex';
import { AskGraph } from './AskGraph';
import type { GraphData } from '../api/graph';
import type { ConnectionView } from '../askConnections';
import { AskChart } from './AskChart';
import { AskRepository } from './AskRepository';
import { AceCode } from './AceCode';
import { LibraryMark } from './LibraryMark';
import type { OpenTool } from './AskTools';
import { caseScore } from './ParityData';

export type ToolPart = { type: string; state?: string; input?: unknown; output?: unknown };

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function known(id: unknown) {
  return typeof id === 'string' ? LIBS.find(lib => lib.id === slug(id)) : undefined;
}

function Example({ lib, text, truncated, standalone }: {
  lib: Lib; text: string; truncated: boolean; standalone: boolean;
}) {
  return <div className="ask-result">
    <details open={standalone}>
      <summary><i aria-hidden="true" className="fa-solid fa-code" />
        {truncated ? lib.name + ' example excerpt' : 'View the published ' + lib.name + ' program'}
      </summary>
      <AceCode language="golang" text={text} label="Go" />
    </details>
    <div className="ask-route-actions">
      <Link href={'/lib/' + lib.id + '#examples'}>Open example</Link>
      <Link href={'/lib/' + lib.id + '#api'}>API reference</Link>
    </div>
  </div>;
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function parity(lib: Lib, result: Record<string, unknown>) {
  const { match, mismatch, total, deviations, upstream } = result;
  if (!count(match) || !count(mismatch) || !count(total) || !count(deviations) ||
      typeof upstream !== 'string' || match + mismatch > total) return null;
  const score = caseScore({ total, match, mismatch });
  return <article className="ask-result ask-score">
    <div className="ask-section-title">
      <strong>{lib.name} vs. {upstream}</strong>
      <Link href={'/lib/' + lib.id + '#parity'}>Parity report</Link>
    </div>
    {score.compared > 0 && <meter aria-label="Parity score" value={match} max={score.compared} />}
    <div><strong>{score.label}</strong>
      {score.compared > 0 && <> · {match} of {score.compared} compared cases matched</>}
      {deviations > 0 && <> · {deviations} declared {deviations === 1 ? 'deviation' : 'deviations'}</>}
    </div>
  </article>;
}

function Matches({ libraries, open }: { libraries: Lib[]; open: OpenTool }) {
  return <div className="ask-matches">
    {libraries.map(lib => <article key={lib.id} className="ask-library">
      <LibraryMark id={lib.id} origin={ecosystemOf(lib)} />
      <div>
        <Link href={'/lib/' + lib.id}>{lib.name}</Link> <small>{ecosystemOf(lib)}</small>
        <p>{lib.tagline}</p>
        <div className="ask-route-actions">
          <button type="button" onClick={() => open('repository', lib)}>Repository</button>
          <button type="button" onClick={() => open('connections', lib)}>Graph</button>
          <button type="button" onClick={() => open('examples', lib)}>Example</button>
        </div>
      </div>
    </article>)}
  </div>;
}

// Stream results as they arrive. Deduplicate identical calls within a turn,
// without collapsing two paths from the same starting package.
export function inlineResults(parts: readonly ToolPart[], open: OpenTool, standalone: boolean,
  graph?: GraphData | null, initialView?: ConnectionView) {
  const seen = new Set<string>();
  const first = (key: string) => {
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };
  const results = new Map<number, React.ReactNode>();
  parts.forEach(({ type, state, output }, i) => {
    if (state !== 'output-available') return;
    if (type === 'tool-findLibraries' && Array.isArray(output)) {
      const libs = output.slice(0, 5).map(item => object(item) ? known(item.library) : undefined)
        .filter((lib): lib is Lib => !!lib && first('match/' + lib.id));
      if (libs.length) results.set(i, <Matches libraries={libs} open={open} />);
      return;
    }
    if (type === 'tool-getSecurityNotes' && Array.isArray(output)) {
      const links = output.slice(0, 8).flatMap(item => {
        if (!object(item) || typeof item.id !== 'string' || typeof item.library !== 'string' ||
            !known(item.library) || !first('report/' + item.library + '/' + item.id)) return [];
        const query = new URLSearchParams({ library: item.library, finding: item.id });
        return [<Link key={query.toString()} href={'/security?' + query}>Report · {item.id}</Link>];
      });
      if (links.length) results.set(i, <div className="ask-route-actions">{links}</div>);
      return;
    }
    if (!object(output)) return;
    const lib = known(output.library);
    if (type === 'tool-getConnections' && output.found === false && Array.isArray(output.candidates) &&
        output.candidates.length && first(JSON.stringify(output.candidates))) {
      results.set(i, <AskGraph output={output} />);
    }
    if (type === 'tool-getConnections' && output.found === true && lib) {
      const target = object(output.target) ? output.target.package : null;
      if (first(JSON.stringify(['graph', output.package, target]))) {
        results.set(i, <AskGraph output={output} graph={graph} initialView={initialView} onExplore={path =>
          open('connections', known(path.split('/')[1]), path)} />);
      }
    }
    if (type === 'tool-getCatalogStats' && Array.isArray(output.rows) && first(JSON.stringify(output))) {
      results.set(i, <AskChart output={output} />);
    }
    if (!lib || output.found !== true || !first(type + '/' + lib.id)) return;
    if (type === 'tool-getRepository') results.set(i, <AskRepository output={output} />);
    if (type === 'tool-getParity') {
      const card = parity(lib, output);
      if (card) results.set(i, card);
    }
    if (type === 'tool-getExample' && typeof output.code === 'string' && output.code.trim()) {
      results.set(i, <Example lib={lib} text={output.code.slice(0, 12001)}
        truncated={output.truncated === true || output.code.length > 12001} standalone={standalone} />);
    }
  });
  return results;
}
