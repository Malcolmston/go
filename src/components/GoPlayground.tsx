'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { withBase } from '../basePath';
import { isPlaygroundFile } from '../playgroundRequest';
import { AceCode } from './AceCode';
import { GoEditor } from './GoEditor';

export type ProjectFile = { name: string; content: string; truncated?: boolean };
type Drafts = Record<string, string>;
type PlaygroundProps = { library: string } & (
  | { variant: 'quick'; source: string }
  | { variant: 'project'; files: ProjectFile[]; heading: (edits: Drafts) => ReactNode }
);

interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
  durationMs: number;
  error?: string;
}

type RunState =
  | { kind: 'idle' | 'stopped' | 'running' }
  | { kind: 'error'; message: string }
  | { kind: 'done'; result: RunResult; input: Drafts };

function editable(file: ProjectFile) {
  return !file.truncated && isPlaygroundFile(file.name);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(URL.revokeObjectURL.bind(URL, url), 1000);
}

function Output({ state, edits }: { state: RunState; edits: Drafts }) {
  if (state.kind === 'error') return <p className="gp-error" role="alert">{state.message}</p>;
  if (state.kind !== 'done') return null;
  const { stdout, stderr, exitCode, timedOut, durationMs, error } = state.result;
  const failed = !!error || timedOut || exitCode !== 0;
  const summary = timedOut ? 'Run timed out' : error ? 'Run failed' : failed ? 'Exit code ' + exitCode : 'Completed';
  return (
    <section className="gp-output" aria-label="Run output">
      <div role={failed ? 'alert' : 'status'} className={failed ? 'gp-error' : 'gp-success'}>
        <strong>{summary}</strong> · {Math.round(durationMs)} ms
        {error && <p>{error}</p>}
      </div>
      {state.input !== edits && <p>Source changed since this run.</p>}
      {stdout && <pre tabIndex={0} aria-label="Standard output">{stdout}</pre>}
      {stderr && <pre tabIndex={0} className="gp-stderr" aria-label="Standard error">{stderr}</pre>}
      {!stdout && !stderr && !error && <p>No output.</p>}
    </section>
  );
}

// Remount if a host swaps libraries without first unmounting its route.
export function GoPlayground(props: PlaygroundProps) {
  const key = props.library + '/' + (props.variant === 'quick' ? props.source : 'project');
  return <Playground key={key} {...props} />;
}

function Playground(props: PlaygroundProps) {
  const { library, variant } = props;
  const files: ProjectFile[] = props.variant === 'quick'
    ? [{ name: 'main.go', content: props.source }] : props.files;
  const [selected, setSelected] = useState('main.go');
  const [edits, setEdits] = useState<Drafts>({});
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<RunState>({ kind: 'idle' });
  const [downloaded, setDownloaded] = useState('');
  const request = useRef<AbortController | null>(null);
  const active = files.find(file => file.name === selected) ?? files[0];
  const { name, content } = active;
  const value = edits[name] ?? content;
  const running = state.kind === 'running';
  const changed = Object.keys(edits).length > 0;
  const incomplete = files.some(file => file.truncated && !/^readme/i.test(file.name));

  useEffect(() => () => request.current?.abort(), []);

  const onEdit = useCallback((text: string) => {
    setEdits(previous => {
      const next = { ...previous };
      if (text === content) delete next[name];
      else next[name] = text;
      return next;
    });
  }, [name, content]);

  function stop() {
    request.current?.abort();
    request.current = null;
    setState({ kind: 'stopped' });
  }

  function reset() {
    setEdits({});
    setRevision(previous => previous + 1);
    setState({ kind: 'idle' });
    setDownloaded('');
  }

  async function run() {
    if (request.current || incomplete) return;
    if (!(edits['main.go'] ?? files[0].content).trim()) {
      setState({ kind: 'error', message: 'Add your program to main.go before running.' });
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setState({ kind: 'running' });
    // Take a snapshot. Edits made during execution belong to the next run.
    const source = Object.fromEntries(files.filter(editable).map(file =>
      [file.name, edits[file.name] ?? file.content]));
    const body = variant === 'quick' ? { library, variant, files: source } : { library, files: source };
    try {
      const response = await fetch(withBase('api/playground'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setState({ kind: 'error', message: typeof result?.error === 'string' && result.error
          ? result.error : 'Run failed (HTTP ' + response.status + '). Try again.' });
      } else if (typeof result?.stdout !== 'string' || typeof result.stderr !== 'string' ||
          typeof result.exitCode !== 'number' || typeof result.durationMs !== 'number' ||
          typeof result.timedOut !== 'boolean' || (result.error != null && typeof result.error !== 'string')) {
        setState({ kind: 'error', message: 'The runner gave an unreadable response. Try again.' });
      } else {
        setState({ kind: 'done', result, input: edits });
      }
    } catch {
      if (!controller.signal.aborted) {
        setState({ kind: 'error', message: 'Could not reach the runner. Check your connection and try again.' });
      }
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  const download = (
    <button type="button" disabled={!!active.truncated} onClick={() => {
      downloadBlob(new Blob([value], { type: 'text/plain;charset=utf-8' }), name.split('/').pop() || name);
      setDownloaded(name);
    }}>
      <i className="fa-solid fa-download" aria-hidden="true" /> Download
    </button>
  );

  return (
    <>
      {props.variant === 'project' && (
        <>
          {props.heading(edits)}
          <div className="lib-files" role="group" aria-label="Project files">
            {files.map(file => (
              <button key={file.name} type="button" aria-pressed={name === file.name}
                onClick={() => { setSelected(file.name); setDownloaded(''); }}>
                {file.name}
                {edits[file.name] !== undefined && <span className="gp-changed" title="Edited" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </>
      )}
      <div className={'gp-box ' + (variant === 'quick' ? 'gp-quick' : 'portal-example-code')}
        onKeyDownCapture={event => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.stopPropagation();
            if (!running && !event.repeat) void run();
          }
        }}>
        <p role="status" className="sr-only">{downloaded ? downloaded + ' download requested' : ''}</p>
        {active.truncated && <p>Preview is shortened. View the complete file in the repository.</p>}
        {editable(active) ? (
          <GoEditor key={name + '/' + revision} name={name} value={value} onEdit={onEdit}
            download={download} compact={variant === 'quick'} />
        ) : (
          <AceCode key={name} numbered text={content} label={name + ' · Read only'}
            language={name.endsWith('.md') ? 'markdown' : 'golang'} actions={download} />
        )}
        <div className="gp-controls">
          <button className="gp-run" type="button" disabled={incomplete}
            aria-keyshortcuts={running ? undefined : 'Control+Enter Meta+Enter'}
            onClick={running ? stop : run}>
            <i className={'fa-solid ' + (running ? 'fa-stop' : 'fa-play')} aria-hidden="true" />
            {running ? 'Stop' : 'Run'}
          </button>
          <span className="gp-shortcut" aria-hidden="true">Ctrl / ⌘ + Enter</span>
          <span className="gp-status" role="status">
            {incomplete ? 'Full source required' : running ? 'Running…' : state.kind === 'stopped' ? 'Stopped' :
              changed ? 'Edited' : 'Runs in a sandbox · 20s limit · No external network'}
          </span>
          <button type="button" onClick={reset} disabled={running || (!changed && state.kind === 'idle')}
            title="Restore the original files and clear output">
            <i className="fa-solid fa-rotate-left" aria-hidden="true" /> Reset
          </button>
        </div>
        <Output state={state} edits={edits} />
      </div>
    </>
  );
}
