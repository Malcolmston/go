import { useState } from 'react';
import type { ExampleDoc } from '../../api/_lib/data';
import type { Lib } from '../data';
import { AceCode, type Language } from './AceCode';
import { ExampleProject } from './ExampleProject';
import { Html } from './Html';
import { GoPlayground } from './GoPlayground';
import { repoKey } from '../parityLookup';
import { SecH } from './SecH';

export interface Guide {
  original?: string;
  summary: string;
  goNote?: string;
  quickStart: string;
  quickCode?: string;
  features?: string[];
  goVersion?: string;
  version?: string;
}

// Remove only legacy syntax markup. Preserve HTML, XML and named entities
// that are literal values in the examples.
export function sourceText(code: string) {
  return code.replace(/<span class="tok-\w+">([\s\S]*?)<\/span>/g, '$1')
    .replaceAll('&gt;', '>').replaceAll('&lt;', '<').trim();
}

const sourceLabels: Record<string, string> = {
  pandas: 'Python', matplotlib: 'Python', numpy: 'Python', sqlite: 'C',
  gltf: 'Three.js', redis: 'redis-cli', jq: 'Shell', rrule: 'JavaScript',
};
const languages: Record<string, Language> = {
  Python: 'python', Elixir: 'elixir', Ruby: 'ruby', Java: 'java', Rust: 'rust',
  C: 'c_cpp', Shell: 'sh', 'redis-cli': 'sh',
};

function usesSQLiteDriver(lib: Lib) {
  return lib.id === 'sequelize' || lib.id === 'migrate';
}

export function installCommand(lib: Lib, version?: string) {
  if (lib.tool) return 'go install ' + lib.pkg + '@' + (version || 'latest');
  // Some quick starts import a subpackage or register an additional driver.
  const target = lib.pkg + (lib.id === 'd3' ? '/scale' : lib.id === 'streamlit' ? '/st' : '');
  const extra = usesSQLiteDriver(lib) ? ' modernc.org/sqlite@v1.37.0' : '';
  return 'go get ' + target + (version ? '@' + version : '') + extra;
}

function Install({ lib, guide }: { lib: Lib; guide?: Guide }) {
  return (
    <section className="lib-section">
      <div className="lib-section-row">
        <SecH id={lib.id + '-install'}>Install</SecH>
        {guide?.goVersion && <span className="lib-runtime">Example uses Go {guide.goVersion}</span>}
      </div>
      {lib.tool ? (
        <p>Install the command, then make sure your Go binary directory is on <code>PATH</code>.</p>
      ) : (
        <p>Run this in your Go module. In a new directory, run <code>go mod init example.com/demo</code> first.
          {usesSQLiteDriver(lib) && ' This example also installs a SQLite driver.'}</p>
      )}
      <AceCode label="Terminal" language="sh" text={installCommand(lib, guide?.version)} />
    </section>
  );
}

interface OverviewProps {
  lib: Lib;
  guide?: Guide;
  showApi: () => void;
  showExample?: () => void;
}

export function LibraryOverview({ lib, guide, showApi, showExample }: OverviewProps) {
  const [expanded, setExpanded] = useState(false);
  const features = guide?.features ?? lib.features;
  const code = sourceText(guide?.quickCode ?? lib.go_code);
  const complete = /^package main\b/m.test(code);
  const original = lib.node.split(' ')[0];
  return (
    <>
      <div className="lib-intro">
        <p>{guide?.summary ?? lib.blurb.replace(/<\/?(?:code|b)>/g, '')}</p>
        {!lib.tool && <a href={'https://github.com/' + original} target="_blank" rel="noopener noreferrer">
          <i aria-hidden="true" className="fa-solid fa-arrow-up-right-from-square" />
          {guide?.original ?? lib.name} upstream · {original}
        </a>}
      </div>
      <div className="lib-columns">
        <div>
          <Install lib={lib} guide={guide} />
          <section className="lib-section">
            <SecH id={lib.id + '-quick'}>Quick start</SecH>
            {lib.tool && complete
              ? <p>Run the pinned CLI to see its commands. Try changing <code>--help</code> to <code>new</code>, <code>--help</code> as two arguments for project creation options.</p>
              : guide?.quickStart && <p>{guide.quickStart}</p>}
            {complete ? (
              <GoPlayground library={repoKey(lib)} variant="quick" source={code} />
            ) : (
              <AceCode label={lib.tool ? 'Terminal' : 'Go snippet'}
                language={lib.tool ? 'sh' : 'golang'} text={code} />
            )}
            {lib.tool && complete && (
              <>
                <h4>Start a project locally</h4>
                <p>{guide?.quickStart}</p>
                <AceCode label="Terminal" language="sh" text={lib.go_code} />
              </>
            )}
            {showExample && <button type="button" className="lib-action" onClick={showExample}>
              Open example project <i className="fa-solid fa-arrow-right" aria-hidden="true" />
            </button>}
          </section>
        </div>
        <div className="lib-capabilities">
          {guide?.goNote && (
            <section className="lib-section">
              <SecH>{lib.tool ? 'Tooling' : 'Working in Go'}</SecH>
              <p>{guide.goNote}</p>
            </section>
          )}
          <section className="lib-section">
            <SecH id={lib.id + '-feat'}>Features</SecH>
            <ul className="feat" id={lib.id + '-features'}>
              {features.map((feature, index) => (
                <li key={feature} hidden={!expanded && index >= 5}><Html html={feature} /></li>
              ))}
            </ul>
            <div className="lib-actions">
              {features.length > 5 && (
                <button type="button" className="lib-action" aria-expanded={expanded}
                  aria-controls={lib.id + '-features'} onClick={() => setExpanded(value => !value)}>
                  {expanded ? 'Show fewer' : 'Show all ' + features.length}
                  <i className={'fa-solid fa-chevron-' + (expanded ? 'up' : 'down')} aria-hidden="true" />
                </button>
              )}
              <button type="button" className="lib-action" onClick={showApi}>
                API docs <i className="fa-solid fa-arrow-right" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

interface ExamplesProps {
  lib: Lib;
  example?: ExampleDoc | null;
  pending: boolean;
  failed: boolean;
  retry: () => void;
}

export function LibraryExamples({ lib, example, pending, failed, retry }: ExamplesProps) {
  const source = sourceLabels[lib.id] ?? lib.source ?? 'Node.js';
  const extra = sourceText(lib.integrate);
  return (
    <>
      {example ? <ExampleProject example={example} /> : pending && (
        <section aria-label="Runnable example project" aria-busy={!failed}>
          {failed ? (
            <><p>Couldn’t load the example project.</p>
              <button className="btn" type="button" onClick={retry}>Try again</button></>
          ) : <p role="status">Loading example project…</p>}
        </section>
      )}
      {!lib.tool && (
        <section className="lib-section">
          <SecH id={lib.id + '-cmp'}>{source} → Go</SecH>
          <p>Compare the calls and data types used in {source} and Go.</p>
          <div className="lib-comparison">
            <AceCode label={source} language={languages[source] ?? 'javascript'} text={sourceText(lib.node_code)} />
            <AceCode label="Go" language="golang" text={sourceText(lib.go_code)} />
          </div>
        </section>
      )}
      {extra && !/^go get /.test(extra) && (
        <section className="lib-section">
          <SecH id={lib.id + '-more'}>{lib.tool ? 'Check and build the project' : 'Going further'}</SecH>
          <AceCode label={lib.tool ? 'Terminal' : 'Go snippet'} language={lib.tool ? 'sh' : 'golang'} text={extra} />
        </section>
      )}
    </>
  );
}
