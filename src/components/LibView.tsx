import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import Link from 'next/link';
import { gitSource, repositoryPage } from '../services';
import { DocsApp } from 'go-ui';
import type { Lib } from '../data';
import { repoKey } from '../parityLookup';
import { withBase } from '../basePath';
import { LibraryMark } from './LibraryMark';
import { ecosystemOf } from '../libraryOrigins';
import { AceCode } from './AceCode';
import { SecH } from './SecH';
import type { ExampleDoc } from '../../api/_lib/data';
import { ParityPanel, type ParityPanelData } from './ParityPanel';
import { LibraryOverview, LibraryExamples, type Guide } from './LibraryGuide';

export interface LibViewProps {
  lib: Lib;
  example?: ExampleDoc | null;
  exampleId?: string;
  parityReport?: ParityPanelData | null;
  guide?: Guide;
}

const sections = [
  { id: 'overview', label: 'Overview' },
  { id: 'examples', label: 'Examples' },
  { id: 'api', label: 'API' },
  { id: 'parity', label: 'Parity' },
] as const;
type Section = typeof sections[number]['id'];

function sectionForHash(hash: string): Section {
  if (/^#(?:sym-|doc\/)/.test(hash)) return 'api';
  return sections.find(item => '#' + item.id === hash)?.id ?? 'overview';
}

function GoExample({ code }: { code: string }) {
  return <AceCode label="Go" language="golang" text={code} />;
}

export function LibView({ lib, example, exampleId, parityReport, guide }: LibViewProps) {
  const [sub, setSub] = useState<Section>('overview');
  const [ready, setReady] = useState(false);
  const tabRefs = useRef<Partial<Record<Section, HTMLButtonElement | null>>>({});
  const tabId = (id: Section) => lib.id + '-tab-' + id;
  const panelId = (id: Section) => lib.id + '-panel-' + id;
  const docKey = repoKey(lib);
  useEffect(() => {
    const sync = () => setSub(sectionForHash(window.location.hash));
    sync();
    setReady(true);
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);

  function select(next: Section, fromContent = false) {
    if (sub !== next) {
      window.history.replaceState(window.history.state, '', '#' + next);
      setSub(next);
    }
    if (fromContent) {
      const tab = tabRefs.current[next];
      tab?.focus({ preventScroll: true });
      tab?.scrollIntoView?.({ block: 'nearest' });
    }
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const i = sections.findIndex(t => t.id === sub);
    let index: number;
    switch (event.key) {
      case 'ArrowRight': index = (i + 1) % sections.length; break;
      case 'ArrowLeft': index = (i + sections.length - 1) % sections.length; break;
      case 'Home': index = 0; break;
      case 'End': index = sections.length - 1; break;
      default: return;
    }
    event.preventDefault();
    const next = sections[index].id;
    select(next);
    tabRefs.current[next]?.focus();
  }

  const [loadedExample, setLoadedExample] = useState<ExampleDoc | null>(null);
  const [exampleFailed, setExampleFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const project = example ?? loadedExample;
  useEffect(() => {
    if (sub !== 'examples' || !exampleId || project) return;
    const controller = new AbortController();
    setExampleFailed(false);
    fetch(withBase('example-projects/' + encodeURIComponent(exampleId) + '.json'), { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Example unavailable');
        return response.json();
      })
      .then((value: ExampleDoc) => {
        if (typeof value.code !== 'string' || typeof value.path !== 'string') throw new Error('Invalid example');
        if (!controller.signal.aborted) setLoadedExample(value);
      })
      .catch(() => { if (!controller.signal.aborted) setExampleFailed(true); });
    return () => controller.abort();
  }, [sub, exampleId, project, retry]);

  return (
    <section className="view active library-view" id={'view-' + lib.id}
      style={{ '--lib-accent': lib.accent } as CSSProperties}>
      <header className="lib-heading">
        <LibraryMark id={lib.id} origin={ecosystemOf(lib)} className="lib-logo" />
        <div className="lib-title">
          <h2>{lib.name} {!lib.tool && <span>for Go</span>}</h2>
          <div className="lib-path">{lib.pkg}</div>
        </div>
        <div className="lib-links">
          <a href={gitSource(lib.id)} target="_blank" rel="noopener noreferrer">
            <i className="fa-solid fa-code-branch" aria-hidden="true" /> Git
          </a>
          <Link href={repositoryPage(lib.id)}><i className="fa-solid fa-box-open" aria-hidden="true" /> Go Repository</Link>
          <a href={lib.repo} target="_blank" rel="noopener noreferrer">
            <i className="fa-brands fa-github" aria-hidden="true" /> GitHub
          </a>
          {!lib.inRepo && <a href={lib.repo + '/releases'} target="_blank" rel="noopener noreferrer">
            <i className="fa-solid fa-tag" aria-hidden="true" /> Releases
          </a>}
        </div>
        <p>{lib.tagline}</p>
      </header>
      <div className="libtabs" role="tablist" aria-label={lib.name + ' sections'}>
        {sections.map(({ id, label }) => (
          <button key={id} type="button" role="tab" disabled={!ready} id={tabId(id)}
            aria-selected={sub === id} aria-controls={panelId(id)} tabIndex={sub === id ? 0 : -1}
            ref={el => { tabRefs.current[id] = el; }}
            className={'libtab' + (sub === id ? ' active' : '')}
            onClick={() => select(id)} onKeyDown={onTabKeyDown}>
            {label}
          </button>
        ))}
      </div>
      <div key={sub} className="libpanel" role="tabpanel" id={panelId(sub)}
        aria-labelledby={tabId(sub)} tabIndex={0}>
        {sub === 'overview' && (
          <LibraryOverview lib={lib} guide={guide} showApi={() => select('api', true)}
            showExample={example || exampleId ? () => select('examples', true) : undefined} />
        )}
        {sub === 'examples' && (
          <LibraryExamples lib={lib} example={project} pending={!!exampleId}
            failed={exampleFailed} retry={() => setRetry(value => value + 1)} />
        )}
        {sub === 'api' && (
          <>
            <SecH id={lib.id + '-api'}>API reference</SecH>
            <DocsApp embedded exampleRenderer={GoExample} url={withBase('docs/' + docKey + '.json')} title={lib.pkg}
              hashRouting={false} searchEndpoint={withBase('api/search')} library={docKey} />
          </>
        )}
        {sub === 'parity' && <ParityPanel lib={lib} report={parityReport} />}
      </div>
    </section>
  );
}
