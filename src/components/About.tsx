import { useEffect, useState } from 'react';
import Link from 'next/link';
import { groupByOrigin } from '../libraryOrigins';
import { LibraryMark } from './LibraryMark';
import { gitSource, GO_GIT, GO_REPOSITORY } from '../services';
import { LIBS } from '../data';
import { EcosystemIcon, ecosystemOf } from './EcosystemIcon';
import { ReleaseMenu } from './ReleaseMenu';

const dependencies: Record<string, string> = {
  chalk: 'x/term',
  sequelize: 'SQLite (tests)',
  reactcli: 'cobra, fsnotify, chalk',
};
const modules = LIBS.map(lib => {
  const ecosystem = ecosystemOf(lib);
  const search = [lib.name, lib.id, lib.pkg, lib.node, ecosystem, ...lib.tags].join(' ').toLowerCase();
  return { lib, ecosystem, search };
});
const ecosystems = [...new Set(modules.map(row => row.ecosystem))].sort();

export function About() {
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('');
  const [notice, setNotice] = useState<{ path: string; copied: boolean } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2400);
    return () => clearTimeout(timer);
  }, [notice]);

  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = modules.filter(row => terms.every(term => row.search.includes(term)));
  const filtered = source ? matches.filter(row => row.ecosystem === source) : matches;
  const options = [
    { value: '', label: 'All ecosystems', count: matches.length },
    ...ecosystems.map(name => ({
      value: name, label: name, count: matches.filter(row => row.ecosystem === name).length,
    })),
  ];

  async function copyPath(path: string) {
    try {
      await navigator.clipboard.writeText(path);
      setNotice({ path, copied: true });
    } catch {
      setNotice({ path, copied: false });
    }
  }

  return (
    <section className="view active discovery" id="view-about">
      <header className="portal-page-head">
        <h1>About</h1>
        <p className="lead">
          <strong>GoPorted</strong> brings familiar libraries from JavaScript, Python and other ecosystems to Go.
          Browse the source in <a target="_blank" rel="noopener noreferrer" href={GO_GIT}>GoPorted Git</a> or install a published version from the <Link href={GO_REPOSITORY}>Go repository</Link>.
        </p>
      </header>

      <div className="about-context">
        <section>
          <h2>How the ports work</h2>
          <p>Each port adapts an upstream API to Go types and error handling. Open a library to find its install command, try a quick start and browse its exported functions.</p>
          <Link href="/explore">Explore packages <i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>
        </section>
        <section>
          <h2>What parity measures</h2>
          <p>Parity tests compare the same inputs in Go and the original library. A score describes the cases tested. Check the report for differences that matter to your code.</p>
          <Link href="/parity">Read parity reports <i className="fa-solid fa-arrow-right" aria-hidden="true" /></Link>
        </section>
      </div>

      <section aria-labelledby="module-index" className="about-index">
        <div className="discovery-title">
          <h2 id="module-index">Module index</h2>
          <span role="status">{filtered.length} of {modules.length} modules</span>
        </div>
        <div className="about-tools">
          <label className="discovery-search">
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true" />
            <input type="search" value={query} onChange={event => setQuery(event.target.value)}
              aria-label="Filter modules" placeholder="Library, upstream or import path" />
          </label>
          <ReleaseMenu hideLabel ecosystem label="Filter by ecosystem" value={source} options={options} onChange={setSource} />
          {(source || query) && <button type="button" onClick={() => { setQuery(''); setSource(''); }}>Reset filters</button>}
        </div>
        <span className="sr-only" aria-live="polite">
          {notice && (notice.copied ? 'Copied ' + notice.path : 'Clipboard unavailable. Select the import path to copy it.')}
        </span>
        {filtered.length === 0 ? (
          <p className="discovery-empty">No modules match these filters. Try a shorter name or choose another ecosystem.</p>
        ) : (
          <table className="about-modules">
            <caption className="sr-only">Go libraries, their upstream projects, import paths and dependency manifests</caption>
            <thead>
              <tr>
                <th scope="col">Library</th>
                <th scope="col">Upstream</th>
                <th scope="col">Ecosystem</th>
                <th scope="col">Module path</th>
                <th scope="col">Dependencies</th>
              </tr>
            </thead>
            {groupByOrigin(filtered, row => row.ecosystem).map(([origin, rows]) => (
            <tbody key={origin} aria-label={origin + ' libraries'} data-origin={origin}>
              {rows.map(({ lib, ecosystem }) => (
                <tr key={lib.id}>
                  <th scope="row">
                    <Link prefetch={false} href={`/lib/${lib.id}`}><LibraryMark id={lib.id} origin={ecosystem} />{lib.name}</Link>
                  </th>
                  <td data-label="Upstream">{lib.node}</td>
                  <td data-label="Ecosystem"><span className="eco-name"><EcosystemIcon name={ecosystem} />{ecosystem}</span></td>
                  <td data-label="Module path">
                    <div className="about-path">
                      <code>{lib.pkg}</code>
                      <button type="button" onClick={() => copyPath(lib.pkg)} aria-label={'Copy ' + lib.pkg} title="Copy module path">
                        {notice?.path === lib.pkg
                          ? notice.copied ? 'Copied' : 'Select text'
                          : <i className="fa-solid fa-copy" aria-hidden="true" />}
                      </button>
                    </div>
                  </td>
                  <td data-label="Dependencies">
                    <div>{dependencies[lib.id] && <small>{dependencies[lib.id]}</small>}
                      <a href={`${gitSource(lib.id)}?path=go.mod&view=file`} target="_blank" rel="noopener noreferrer" aria-label={lib.name + ' dependency manifest'}>
                        go.mod <i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" />
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            ))}
          </table>
        )}
      </section>
      <footer className="about-footer">
        <span>These independent implementations are unaffiliated with the original projects.</span>
        <a target="_blank" rel="noopener noreferrer" href="https://github.com/malcolmston/go/blob/main/LICENSE">MIT License</a>
        <a target="_blank" rel="noopener noreferrer" href="https://github.com/malcolmston/go">Website source on GitHub</a>
        <Link href="/developers">API and MCP access</Link>
      </footer>
    </section>
  );
}
