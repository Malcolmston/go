'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Ace } from 'ace-builds';
import { copyTextAsync } from 'go-ui';
import { ReleaseMenu } from './ReleaseMenu';

const modes = {
  golang: () => import('ace-builds/src-noconflict/mode-golang'),
  sql: () => import('ace-builds/src-noconflict/mode-sql'),
  html: () => import('ace-builds/src-noconflict/mode-html'),
  text: () => Promise.resolve(),
};

interface EditorProps {
  name: string;
  value: string;
  onEdit: (value: string) => void;
  download: ReactNode;
  compact: boolean;
}

function modeFor(name: string): keyof typeof modes {
  if (name.endsWith('.go')) return 'golang';
  if (name.endsWith('.sql')) return 'sql';
  if (/\.(html|mustache)$/.test(name)) return 'html';
  return 'text';
}

// Each file mounts its own editor. React keeps the drafts across file changes,
// while Ace owns cursor position, selection, and undo during an editing session.
export function GoEditor({ name, value, onEdit, download, compact }: EditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const fallback = useRef<HTMLTextAreaElement>(null);
  const editor = useRef<Ace.Editor | null>(null);
  const initial = useRef(value);
  const [status, setStatus] = useState<'loading' | 'ready' | 'plain'>('loading');
  const [wrap, setWrap] = useState(compact);
  const [feedback, setFeedback] = useState('Copy');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const label = 'Edit ' + name;

  useEffect(() => {
    if (window.matchMedia?.('(max-width: 640px)').matches) setWrap(true);
    return () => clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    const node = host.current;
    if (!node) return;
    let disposed = false;
    const mode = modeFor(name);
    async function mount() {
      const ace = await import('ace-builds');
      await Promise.all([modes[mode](), import('ace-builds/src-noconflict/ext-searchbox')]);
      if (disposed) return;

      const instance = ace.edit(node, {
        useWorker: false,
        showPrintMargin: false,
        tabSize: 4,
        useSoftTabs: mode !== 'golang',
        displayIndentGuides: false,
        showFoldWidgets: false,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
        fontSize: 13,
        textInputAriaLabel: label,
        enableKeyboardAccessibility: true,
      });
      editor.current = instance;
      instance.session.setMode('ace/mode/' + mode);
      instance.setValue(initial.current, -1);
      instance.session.on('change', () => onEdit(instance.getValue()));
      instance.resize(true);
      setStatus('ready');
    }
    mount().catch(() => {
      // A missing syntax chunk should never prevent editing and running.
      if (!disposed) setStatus('plain');
    });
    return () => {
      disposed = true;
      editor.current?.destroy();
      editor.current = null;
    };
  }, [name, label, onEdit]);

  useEffect(() => {
    if (status === 'ready') editor.current?.session.setUseWrapMode(wrap);
  }, [status, wrap]);

  const lines = useMemo(() => value.replace(/\r?\n$/, '').split(/\r?\n/), [value]);
  const functions = useMemo(() => {
    if (!name.endsWith('.go')) return [];
    return lines.flatMap((line, row) => {
      const fn = /^func\s+(?:\([^)]+\)\s+)?(\w+)/.exec(line)?.[1];
      return fn ? [{ fn, row }] : [];
    });
  }, [name, lines]);

  function jump(row: number) {
    if (status === 'ready' && editor.current) {
      editor.current.gotoLine(row + 1, 0, false);
      editor.current.scrollToLine(row, false, false);
      editor.current.focus();
    } else if (fallback.current) {
      const field = fallback.current;
      const offset = lines.slice(0, row).join('\n').length + (row ? 1 : 0);
      field.focus();
      field.setSelectionRange(offset, offset);
      field.scrollTop = row * parseFloat(getComputedStyle(field).lineHeight);
    }
  }

  async function copy() {
    const copied = await copyTextAsync(value);
    setFeedback(copied ? 'Copied' : 'Copy failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFeedback('Copy'), 1700);
  }

  return (
    <div className="lib-code">
      <div className="lib-code-tools">
        <span className="lib-code-label">{name} · {lines.length} {lines.length === 1 ? 'line' : 'lines'}</span>
        {functions.length > 1 && (
          <ReleaseMenu label="Jump to function" hideLabel placeholder="Jump to function"
            value="" disabled={status === 'loading'}
            options={functions.map(({ fn, row }) => ({ value: String(row), label: fn + ' · ' + (row + 1) }))}
            onChange={line => jump(Number(line))} />
        )}
        <button type="button" aria-pressed={wrap} onClick={() => setWrap(current => !current)}>Wrap lines</button>
        {download}
        <button type="button" className="copy" onClick={copy}>
          <i aria-hidden="true" className={feedback === 'Copied' ? 'fa-solid fa-check' : 'fa-solid fa-copy'} />
          <span aria-live="polite">{feedback}</span>
        </button>
      </div>
      <div className="gp-editor" data-state={status}
        style={{ '--gp-rows': Math.max(8, Math.min(lines.length + 2, 32)) } as CSSProperties}>
        <div className="gp-ace" ref={host} />
        {status === 'loading' && <pre aria-label={name} aria-busy="true">{value}</pre>}
        {status === 'plain' && (
          <textarea ref={fallback} aria-label={label} value={value} spellCheck={false}
            wrap={wrap ? 'soft' : 'off'} onChange={event => onEdit(event.target.value)} />
        )}
      </div>
    </div>
  );
}
