'use client';

import { lazy, Suspense, useMemo, useState } from 'react';
import { copyTextAsync } from 'go-ui';
import { AceCode } from '../../src/components/AceCode';
import { downloadBlob } from '../../src/components/GoPlayground';
import { LocalFileEditor, type useLocalFork } from './LocalFork';
import { gitLanguage } from './language';
import { GoPortedPreview, parsePreview } from './GoPortedPreview';
import './file-viewer.css';

const FileCompare = lazy(() => import('./FileCompare'));
const GitMarkdown = lazy(() => import('./GitMarkdown').then(module => ({ default: module.GitMarkdown })));

export default function FileViewer({ id, path, text, currentHash, refName, refs, linkFor, local, permalink }: {
  id: string; path: string; text: string; currentHash: string; refName: string; permalink: string;
  refs: { name: string; shortName: string; kind: string; hash: string }[];
  linkFor: (path: string, directory: boolean) => string; local?: ReturnType<typeof useLocalFork>;
}) {
  const filename = path.split('/').at(-1) || path;
  const fork = local?.fork;
  const saved = fork && Object.hasOwn(fork.files, path) ? fork.files[path].text : text;
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? saved;
  const lines = value ? value.replace(/\n$/, '').split('\n').length : 0;
  const language = gitLanguage(path);
  const markdown = language === 'markdown';
  const [mode, setMode] = useState(fork ? 'Source' : 'Preview');
  // Avoid parsing YAML on every keystroke. Parse a draft when the reader switches views.
  const renderText = mode === 'Source' ? saved : value;
  const preview = useMemo(() => parsePreview(path, renderText), [path, renderText]);
  const canPreview = markdown || preview;
  const display = mode === 'Preview' && !canPreview && draft === null ? 'Source' : mode;
  const [feedback, setFeedback] = useState('');
  const options = refs.filter(r => r.name !== refName).map(r => ({
    value: r.name, label: r.shortName + (r.kind === 'tag' ? ' · Tag' : ''),
  })).reverse();
  if (fork) options.unshift({ value: 'local-base', label: 'Fork base · ' + currentHash.slice(0, 8) });
  const current = fork?.branch ?? refs.find(r => r.name === refName)?.shortName ?? currentHash.slice(0, 8);
  const modes = [...(canPreview || display === 'Preview' ? ['Preview'] : []),
    'Source', 'Plain', 'Compare'];

  async function copy(kind: string, data: string) {
    const copied = await copyTextAsync(data);
    setFeedback(copied ? kind + ' copied' : 'Couldn’t copy ' + kind.toLowerCase());
  }

  return <section className="git-viewer sentry-block" aria-label="Repository file">
    <div className="git-file-bar">
      <div className="git-file-modes" role="group" aria-label="File display">
        {modes.map(name => <button type="button" key={name} aria-pressed={display === name}
          onClick={() => { setMode(name); setFeedback(''); }}>{name}</button>)}
      </div>
      <div className="git-file-tools">
        <span>{lines} {lines === 1 ? 'line' : 'lines'}</span>
        <button type="button" aria-label="Copy file path" title="Copy file path" onClick={() => copy('Path', path)}>
          <i className="fa-regular fa-copy" aria-hidden="true" /></button>
        {!fork && <button type="button" aria-label="Copy permalink" title="Copy link to this commit"
          onClick={() => copy('Permalink', new URL(permalink, window.location.href).href)}>
          <i className="fa-solid fa-link" aria-hidden="true" /></button>}
        {(!fork || display !== 'Source') && <button type="button" aria-label="Download file" title="Download file"
          onClick={() => downloadBlob(new Blob([value], { type: 'text/plain;charset=utf-8' }), filename)}>
          <i className="fa-solid fa-download" aria-hidden="true" /></button>}
      </div>
    </div>
    {feedback && <p role="status">{feedback}</p>}
    {local && <div hidden={display !== 'Source'}>
      <LocalFileEditor path={path} original={text} workspace={local} onDraft={setDraft} />
    </div>}
    {draft !== null && display !== 'Source' && <p>Unsaved draft · Return to Source to save.</p>}
    {!local && display === 'Source' && <AceCode label={filename} text={value} numbered language={language} />}
    {display === 'Plain' && <pre className="git-plain" aria-label="Plain text" tabIndex={0}>{value}</pre>}
    <Suspense fallback={<p role="status">Loading file view…</p>}>
      {display === 'Preview' && (markdown ? <GitMarkdown text={value} path={path} linkFor={linkFor} /> :
        preview ? <GoPortedPreview preview={preview} repo={id} revision={currentHash} /> :
          <p role="status">This draft can’t be previewed. Check its format in Source.</p>)}
      {display === 'Compare' && <FileCompare id={id} path={path} options={options} current={current}
        value={value} original={fork ? text : undefined} />}
    </Suspense>
  </section>;
}
