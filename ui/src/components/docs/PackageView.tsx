import { createContext, useContext, type ComponentType } from 'react';
import type { DocPackage, DocValue, DocFunc, DocType, DocExample } from '../../docs/types';
import { hi } from '../../highlight';
import { DocText } from './DocText';
import { SymbolCard } from './SymbolCard';
import { SummaryTable, docHref, isDeprecated } from './SummaryTable';
import type { SummaryRow } from './SummaryTable';
import { docArray } from './docArray';

export interface PackageViewProps {
  pkg: DocPackage;
  embedded?: boolean;
  exampleRenderer?: ComponentType<{ code: string }>;
}

const ExampleRenderer = createContext<PackageViewProps['exampleRenderer']>(undefined);

// Anchor-id helpers — MUST match the shared scheme so sidebar links and
// summary-table links resolve to the rendered detail cards.
//   value (const/var group): sym-<firstName>
//   func / constructor:       sym-<funcName>
//   type:                     sym-<TypeName>
//   method:                   sym-<recvBase>.<methodName>
function valueId(v: DocValue): string {
  return `sym-${v.names[0] ?? 'value'}`;
}

function funcId(fn: DocFunc): string {
  return fn.recv ? `sym-${recvName(fn.recv)}.${fn.name}` : `sym-${fn.name}`;
}

function recvName(recv: string): string {
  return recv.replace(/^\*/, '').replace(/\[.*$/, '');
}

// firstLine collapses a (possibly multi-line) Go signature to its first line for
// the compact inline signature shown in summary tables.
function firstLine(sig: string): string {
  const line = (sig ?? '').replace(/\r\n?/g, '\n').split('\n')[0].trim();
  return line;
}

function Example({ ex, headingLevel = 3, labeled = true }: { ex: DocExample; headingLevel?: 3 | 4; labeled?: boolean }) {
  const Renderer = useContext(ExampleRenderer);
  return (
    <div className="gd-detail-example">
      {labeled && <div className="gd-detail-label">Example{ex.name ? ` (${ex.name})` : ''}</div>}
      {ex.doc ? <DocText text={ex.doc} headingLevel={headingLevel} /> : null}
      {Renderer ? <Renderer code={ex.code} /> : (
        <pre className="gd-example">
          <code dangerouslySetInnerHTML={{ __html: hi(ex.code) }} />
        </pre>
      )}
      {ex.output ? (
        <>
          <div className="gd-detail-label">Output:</div>
          <pre className="gd-example gd-example-out">
            <code>{ex.output}</code>
          </pre>
        </>
      ) : null}
    </div>
  );
}

// valueRows / funcRows / typeRows build summary-table rows preserving the
// anchor-id scheme so each row links to its detail card.
function valueRows(values: DocValue[]): SummaryRow[] {
  return values.map((v) => ({ id: valueId(v), name: v.names.join(', '), doc: v.doc }));
}

function funcRows(funcs: DocFunc[]): SummaryRow[] {
  return funcs.map((fn) => ({
    id: funcId(fn),
    name: fn.name,
    signature: firstLine(fn.signature),
    doc: fn.doc,
  }));
}

function typeRows(types: DocType[]): SummaryRow[] {
  return types.map((t) => ({
    id: `sym-${t.name}`,
    name: t.name,
    signature: firstLine(t.signature),
    doc: t.doc,
  }));
}

// Package comments can run to several thousand words. Keep the lead in
// view, with longer Go documentation and its named sections one click away.
function PackageNotes({ text }: { text: string }) {
  const separator = /\r?\n[ \t]*\r?\n/.exec(text);
  const rest = separator ? text.slice(separator.index + separator[0].length).trimEnd() : '';
  if (!separator || !rest) return <DocText text={text} headingLevel={4} />;
  const [body, ...sections] = rest.split(/^# (.+)$/m);
  return (
    <>
      <DocText text={text.slice(0, separator.index)} headingLevel={4} />
      <details className="gd-package-notes">
        <summary>More package documentation</summary>
        <DocText text={body} headingLevel={4} />
        {sections.map((title, i) => i % 2 === 0 && (
          <div key={i}>
            <h4>{title}</h4>
            <DocText text={sections[i + 1]} headingLevel={5} />
          </div>
        ))}
      </details>
    </>
  );
}

// PackageView renders a single Go package in a Javadoc/godoc layout: a package
// label + title with optional command badge, status pills, the package doc,
// then summary tables (Constants / Variables / Types / Functions + per-type
// method summaries), and finally a Detail area of deep-linkable SymbolCards for
// every symbol. Every symbol is anchored via #sym-<...> per the shared scheme.
export function PackageView({ pkg, embedded = false, exampleRenderer }: PackageViewProps) {
  const consts = docArray(pkg.consts);
  const vars = docArray(pkg.vars);
  const types = docArray(pkg.types);
  const funcs = docArray(pkg.funcs);
  const hasSummary =
    consts.length > 0 ||
    vars.length > 0 ||
    types.length > 0 ||
    funcs.length > 0;
  const typesWithFuncs = types.filter((t) => docArray(t.funcs).length > 0 || docArray(t.methods).length > 0);
  const pkgExamples = docArray(pkg.examples);

  const path = embedded ? pkg.importPath : undefined;
  const summaries = [
    { id: 'api-constants', label: 'Constants', title: 'Constant Summary', rows: valueRows(consts) },
    { id: 'api-variables', label: 'Variables', title: 'Variable Summary', rows: valueRows(vars) },
    { id: 'api-types', label: 'Types', title: 'Type Summary', rows: typeRows(types) },
    { id: 'api-functions', label: 'Functions', title: 'Function Summary', rows: funcRows(funcs) },
  ].filter(section => section.rows.length > 0);

  return (
    <article className="gd-pkg-view">
      <ExampleRenderer.Provider value={exampleRenderer}>
      {embedded ? (
        <>
          <code className="gd-import" id={'sym-' + pkg.name}
            dangerouslySetInnerHTML={{ __html: hi(pkg.isCommand ? pkg.importPath : 'import "' + pkg.importPath + '"') }} />
          {(hasSummary || pkgExamples.length > 0) && (
            <nav className="gd-jumps" aria-label="Package sections">
              {pkgExamples.length > 0 && <a href={docHref(pkg.importPath, 'api-examples')}>Examples</a>}
              {summaries.map(({ id, label }) => (
                <a key={id} href={docHref(pkg.importPath, id)}>{label}</a>
              ))}
              {typesWithFuncs.length > 0 && <a href={docHref(pkg.importPath, 'api-methods')}>Type members</a>}
              {hasSummary && <a href={docHref(pkg.importPath, 'api-details')}>Details</a>}
            </nav>
          )}
          {!hasSummary && !pkgExamples.length && !pkg.doc && !pkg.synopsis && (
            <p className="gd-status">This package has no documented exports.</p>
          )}
        </>
      ) : (
        <>
          <div className="gd-pkg-label">Package {pkg.importPath}</div>
          <h1 className="gd-title" id={`sym-${pkg.name}`}>
            package {pkg.name}
            {pkg.isCommand ? <span className="gd-cmd">command</span> : null}
          </h1>

          <div className="gd-pills">
            <span className="gd-pill gd-pill-info">import "{pkg.importPath}"</span>
            {pkg.isCommand ? <span className="gd-pill gd-pill-ok">command</span> : null}
            {pkgExamples.length > 0 ? (
              <span className="gd-pill gd-pill-info">
                {pkgExamples.length} example{pkgExamples.length === 1 ? '' : 's'}
              </span>
            ) : null}
          </div>
        </>
      )}

      {embedded
        ? <PackageNotes text={pkg.doc || pkg.synopsis || ''} />
        : <DocText text={pkg.doc || pkg.synopsis} headingLevel={2} />}

      {pkgExamples.length > 0 ? (
        <section className="gd-summary" id={embedded ? 'api-examples' : undefined}>
          <h2 className="gd-section-h">
            Examples
            <span className="gd-count">{pkgExamples.length}</span>
          </h2>
          {pkgExamples.map((ex, i) => embedded ? (
            <details key={i} className="gd-example-fold">
              <summary>{ex.name || 'Example ' + (i + 1)}</summary>
              <Example ex={ex} labeled={false} />
            </details>
          ) : <Example key={i} ex={ex} />)}
        </section>
      ) : null}

      {hasSummary ? (
        <>
          {summaries.map(({ id, label, title, rows }) => (
            <SummaryTable
              key={id}
              id={embedded ? id : undefined}
              packagePath={path}
              title={embedded ? label : title}
              rows={rows}
            />
          ))}
          {typesWithFuncs.map((t, i) => (
            <SummaryTable
              id={embedded && i === 0 ? 'api-methods' : undefined}
              packagePath={path}
              key={`sum-${t.name}`}
              title={embedded ? t.name + ' members' : `type ${t.name} — Methods`}
              rows={[...funcRows(docArray(t.funcs)), ...funcRows(docArray(t.methods))]}
            />
          ))}
        </>
      ) : null}

      {hasSummary && (
        <h2 className="gd-section-h gd-detail-h" id={embedded ? 'api-details' : undefined}>
          {embedded ? 'Details' : 'Detail'}
        </h2>
      )}

      {funcs.map((fn) => (
        <SymbolCard
          key={funcId(fn)}
          id={funcId(fn)}
          heading={`func ${fn.name}`}
          signature={fn.signature}
          doc={fn.doc}
          deprecated={isDeprecated(fn.doc)}
        />
      ))}

      {types.map((t) => (
        <TypeCard key={t.name} type={t} />
      ))}

      {consts.map((c) => (
        <SymbolCard
          key={valueId(c)}
          id={valueId(c)}
          heading={c.names.join(', ')}
          signature={c.signature}
          doc={c.doc}
          deprecated={isDeprecated(c.doc)}
        />
      ))}

      {vars.map((v) => (
        <SymbolCard
          key={valueId(v)}
          id={valueId(v)}
          heading={v.names.join(', ')}
          signature={v.signature}
          doc={v.doc}
          deprecated={isDeprecated(v.doc)}
        />
      ))}
      </ExampleRenderer.Provider>
    </article>
  );
}

// TypeCard renders a type as a SymbolCard whose children are the nested detail
// cards for its constructors, methods, and type-scoped consts/vars, followed by
// the type's runnable examples.
function TypeCard({ type }: { type: DocType }) {
  const consts = docArray(type.consts);
  const vars = docArray(type.vars);
  const funcs = docArray(type.funcs);
  const methods = docArray(type.methods);
  const hasMembers =
    funcs.length > 0 ||
    methods.length > 0 ||
    consts.length > 0 ||
    vars.length > 0;
  const examples = docArray(type.examples);

  return (
    <SymbolCard
      id={`sym-${type.name}`}
      heading={`type ${type.name}`}
      signature={type.signature}
      doc={type.doc}
      deprecated={isDeprecated(type.doc)}
    >
      {hasMembers ? (
        <div className="gd-members">
          {funcs.map((fn) => (
            <SymbolCard
              key={funcId(fn)}
              id={funcId(fn)}
              heading={`func ${fn.name}`}
              signature={fn.signature}
              doc={fn.doc}
              headingLevel={4}
              deprecated={isDeprecated(fn.doc)}
            />
          ))}
          {methods.map((m) => (
            <SymbolCard
              key={funcId(m)}
              id={funcId(m)}
              heading={`func (${m.recv}) ${m.name}`}
              signature={m.signature}
              doc={m.doc}
              headingLevel={4}
              deprecated={isDeprecated(m.doc)}
            />
          ))}
          {consts.map((c) => (
            <SymbolCard
              key={valueId(c)}
              id={valueId(c)}
              heading={c.names.join(', ')}
              signature={c.signature}
              doc={c.doc}
              headingLevel={4}
              deprecated={isDeprecated(c.doc)}
            />
          ))}
          {vars.map((v) => (
            <SymbolCard
              key={valueId(v)}
              id={valueId(v)}
              heading={v.names.join(', ')}
              signature={v.signature}
              doc={v.doc}
              headingLevel={4}
              deprecated={isDeprecated(v.doc)}
            />
          ))}
        </div>
      ) : null}
      {examples.map((ex, i) => (
        <Example key={i} ex={ex} headingLevel={4} />
      ))}
    </SymbolCard>
  );
}
