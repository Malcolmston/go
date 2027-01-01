'use client';

import { useEffect, useState } from 'react';
import { AceCode, type Language } from '../../src/components/AceCode';
import { GoEditor } from '../../src/components/GoEditor';
import { downloadBlob } from '../../src/components/GoPlayground';
import { GO_API } from '../../src/services';
import '../playground.css';
import './local-fork.css';

type Change = { original: string; text: string };
type Fork = { base: string; branch: string; files: Record<string, Change> };
type Workspace = ReturnType<typeof useLocalFork>;
const maxStored = 1024 * 1024;
const storageError = 'Browser storage is unavailable or full. Download your edits before leaving this page.';

function validBranch(branch: string) {
  return /^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(branch) && branch !== 'HEAD' &&
    !branch.includes('..') && branch.split('/').every(part => part && !part.startsWith('.') &&
      !part.endsWith('.') && !part.endsWith('.lock'));
}

// Use only paths that can appear literally in a unified diff header.
function safePath(path: string) {
  return path.length <= 500 && path.split('/').every(part =>
    /^[A-Za-z0-9._-]+$/.test(part) && !['.', '..', '.git', '__proto__'].includes(part.toLowerCase()));
}

function validText(value: string) {
  return typeof value === 'string' && !value.includes('\0') && new TextEncoder().encode(value).length <= 262144;
}

function decode(raw: string): Fork | null {
  if (raw.length > maxStored) return null;
  let value: Fork;
  try { value = JSON.parse(raw); } catch { return null; }
  if (typeof value?.base !== 'string' || !/^[0-9a-f]{40}$/.test(value.base) ||
      typeof value.branch !== 'string' || !validBranch(value.branch) ||
      !value.files || typeof value.files !== 'object' || Array.isArray(value.files)) return null;
  const files = Object.entries(value.files);
  if (files.length > 40 || !files.every(([path, file]) =>
    safePath(path) && validText(file?.original) && validText(file?.text))) return null;
  return { base: value.base, branch: value.branch, files: Object.fromEntries(files.map(
    ([path, { original, text }]) => [path, { original, text }])) };
}

export function useLocalFork(id: string) {
  const key = 'goported-fork-v1:' + id;
  const [state, setState] = useState<{ key: string; fork: Fork | null; raw: string | null }>();
  const [error, setError] = useState('');
  const fork = state?.key === key ? state.fork : null;

  useEffect(() => {
    setError('');
    try {
      const raw = localStorage.getItem(key);
      const loaded = raw === null ? null : decode(raw);
      setState({ key, fork: loaded, raw });
      if (raw !== null && !loaded) setError('This local fork is invalid. Create a new fork to replace it.');
    } catch {
      setState({ key, fork: null, raw: null });
      setError(storageError);
    }
  }, [key]);

  function fail(message: string) { setError(message); return false; }

  function persist(next: Fork | null) {
    try {
      if (state?.key !== key || localStorage.getItem(key) !== state.raw) {
        return fail('The local fork changed in another tab. Download your edits and reload.');
      }
      const raw = next ? JSON.stringify(next) : null;
      if (raw && new TextEncoder().encode(raw).length > maxStored) return fail('This fork exceeds 1 MiB. Download your edits first.');
      if (raw === null) localStorage.removeItem(key);
      else localStorage.setItem(key, raw);
      setState({ key, fork: next, raw });
      setError('');
      return true;
    } catch { return fail(storageError); }
  }

  function create(base: string, branch: string) {
    if (fork) return fail('This repository already has a local fork.');
    if (!/^[0-9a-f]{40}$/.test(base)) return fail('Select a published commit to fork.');
    if (!validBranch(branch)) return fail('Use a short branch name such as fix/readme.');
    return persist({ base, branch, files: {} });
  }

  function save(path: string, original: string, text: string) {
    if (!fork || !safePath(path)) return fail('This path cannot be saved in a local fork.');
    if (!validText(original) || !validText(text)) return fail('Use a text file of at most 256 KiB.');
    const files = { ...fork.files };
    const source = Object.hasOwn(files, path) ? files[path].original : original;
    if (source === text) delete files[path];
    else files[path] = { original: source, text };
    if (Object.keys(files).length > 40) return fail('A local fork can contain up to 40 edited files.');
    return persist({ ...fork, files });
  }

  return { fork, create, save, remove: () => persist(null), error };
}

// Whole-file hunks apply to the exact pinned snapshot. Preserve CRLF and
// distinguish a missing final newline from an empty final line.
function side(value: string, prefix: string) {
  const lines = value ? value.split('\n') : [];
  if (value.endsWith('\n')) lines.pop();
  const body = lines.map(line => prefix + line + '\n').join('');
  return { range: lines.length ? '1,' + lines.length : '0,0',
    body: body + (value && !value.endsWith('\n') ? '\\ No newline at end of file\n' : '') };
}

function patch(files: Fork['files']) {
  return Object.entries(files).map(([path, { original, text }]) => {
    const before = side(original, '-'), after = side(text, '+');
    return 'diff --git a/' + path + ' b/' + path + '\n--- a/' + path + '\n+++ b/' + path +
      '\n@@ -' + before.range + ' +' + after.range + ' @@\n' + before.body + after.body;
  }).join('');
}

const languages = new Map<string, Language>([
  ['go', 'golang'], ['mod', 'golang'], ['md', 'markdown'], ['sh', 'sh'], ['html', 'html'],
  ['js', 'javascript'], ['json', 'javascript'], ['py', 'python'], ['sql', 'sql'],
  ['c', 'c_cpp'], ['h', 'c_cpp'], ['java', 'java'], ['rs', 'rust'], ['rb', 'ruby'],
]);

export function LocalFileEditor({ path, original, workspace }: { path: string; original: string; workspace: Workspace }) {
  const [draft, setDraft] = useState<string | null>(null);
  const { fork, save } = workspace;
  const name = path.split('/').at(-1) || path;
  const changed = fork && Object.hasOwn(fork.files, path);
  const value = changed ? fork.files[path].text : original;
  const download = <button type="button" onClick={() => downloadBlob(
    new Blob([draft ?? value], { type: 'text/plain' }), name)}>Download file</button>;
  return <div className="local-fork-file library-view sentry-block">
    {draft === null ? <AceCode label={name} numbered text={value}
      language={languages.get(name.split('.').pop()?.toLowerCase() || '') || 'text'}
      actions={<>{fork && safePath(path) && <button type="button" onClick={() => setDraft(value)}>Edit</button>}{download}</>} />
      : <>
        <GoEditor name={name} value={draft} onEdit={setDraft} download={download} compact={false} />
        <div className="local-fork-actions">
          <button type="button" onClick={() => { if (save(path, original, draft)) setDraft(null); }}>Save</button>
          <button type="button" onClick={() => setDraft(null)}>Cancel</button>
          <span>Edits stay in this browser.</span>
        </div>
      </>}
    {changed && draft === null && <p role="status">Saved on your local branch.</p>}
  </div>;
}

export function ForkChanges({ id, workspace, fileHref, onRemove }: {
  id: string; workspace: Workspace; fileHref: (path: string) => string; onRemove: () => void;
}) {
  const { fork } = workspace;
  const [confirming, setConfirming] = useState(false);
  if (!fork) return null;
  const paths = Object.keys(fork.files);
  return <section className="local-fork-changes sentry-block" aria-label="Local changes">
    <h2>Local changes <span>({paths.length})</span></h2>
    <p><code>{fork.branch}</code> · Based on <code>{fork.base.slice(0, 9)}</code> · Only in this browser</p>
    {paths.length ? <>
      <ul>{paths.map(path => <li key={path}><a href={fileHref(path)}>{path}</a></li>)}</ul>
      <p>To propose a change against main, sign in and copy one edited .go, .md or .txt file (up to 32 KiB) into the dashboard.
        Download the patch to keep all changes together.</p>
      <div className="local-fork-actions">
        <button type="button" onClick={() => downloadBlob(new Blob([patch(fork.files)], { type: 'text/plain' }), id + '.patch')}>
          Download patch
        </button>
        <a href={GO_API + '/dashboard/new'} target="_blank" rel="noopener noreferrer">Propose a change ↗</a>
      </div>
    </> : <p>Open a text file and choose Edit to start a change.</p>}
    <div className="local-fork-actions">
      {confirming ? <>
        <span>Discard this local fork and all its saved changes?</span>
        <button type="button" onClick={() => { if (workspace.remove()) onRemove(); }}>Confirm discard</button>
        <button type="button" onClick={() => setConfirming(false)}>Keep fork</button>
      </> : <button type="button" onClick={() => setConfirming(true)}>Discard fork</button>}
    </div>
  </section>;
}
