'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { copyTextAsync } from 'go-ui';
import { ReleaseMenu } from './ReleaseMenu';

// Load only the syntax rules the reader needs. The example is selectable HTML,
// so Ace never owns the page's keyboard navigation, focus or scroll position.
const modes = {
  html: () => import('ace-builds/src-noconflict/mode-html'),
  sql: () => import('ace-builds/src-noconflict/mode-sql'),
  text: () => Promise.resolve(), // Text mode ships in the Ace core.
  golang: () => import('ace-builds/src-noconflict/mode-golang'),
  javascript: () => import('ace-builds/src-noconflict/mode-javascript'),
  python: () => import('ace-builds/src-noconflict/mode-python'),
  java: () => import('ace-builds/src-noconflict/mode-java'),
  c_cpp: () => import('ace-builds/src-noconflict/mode-c_cpp'),
  rust: () => import('ace-builds/src-noconflict/mode-rust'),
  elixir: () => import('ace-builds/src-noconflict/mode-elixir'),
  ruby: () => import('ace-builds/src-noconflict/mode-ruby'),
  sh: () => import('ace-builds/src-noconflict/mode-sh'),
  markdown: () => import('ace-builds/src-noconflict/mode-markdown'),
};
export type Language = keyof typeof modes;
type Token = { type: string; value: string };
type Tokenizer = {
  getLineTokens(line: string, state: unknown): { tokens: Token[]; state: unknown };
};

async function tokenizerFor(language: Language): Promise<Tokenizer> {
  const ace = await import('ace-builds');
  await modes[language]();
  const { Mode } = ace.require('ace/mode/' + language);
  return new Mode().getTokenizer();
}

function highlight(lines: string[], tokenizer: Tokenizer): ReactNode[] {
  let state: unknown = 'start';
  return lines.map(line => {
    const next = tokenizer.getLineTokens(line, state);
    state = next.state;
    return next.tokens.map(({ type, value }, index) =>
      type === 'text' ? value :
        <span className={'ace_' + type.replaceAll('.', ' ace_')} key={index}>{value}</span>
    );
  });
}

interface Props {
  text: string;
  label: string;
  language: Language;
  actions?: ReactNode;
  numbered?: boolean;
}

export function AceCode({ text, label, language, actions, numbered = false }: Props) {
  const [mode, setMode] = useState<{ language: Language; tokenizer: Tokenizer }>();
  const [wrap, setWrap] = useState(false);
  const [feedback, setFeedback] = useState('Copy');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pre = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (numbered && typeof window.matchMedia === 'function') setWrap(window.matchMedia('(max-width: 640px)').matches);
  }, [numbered]);
  const lines = useMemo(() => text.replace(/\r?\n$/, '').split(/\r?\n/), [text]);
  useEffect(() => {
    let active = true;
    tokenizerFor(language)
      .then(tokenizer => { if (active) setMode({ language, tokenizer }); })
      .catch(() => { /* Plain source remains readable if a syntax chunk is offline. */ });
    return () => { active = false; };
  }, [language]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const colored = useMemo(() => {
    if (mode?.language !== language) return lines;
    return highlight(lines, mode.tokenizer);
  }, [language, lines, mode]);

  const functions = useMemo(() => {
    if (!numbered || language !== 'golang' || lines.length < 40) return [];
    return lines.flatMap((line, index) => {
      const name = /^func (?:\([^)]+\) )?(\w+)/.exec(line)?.[1];
      return name ? [{ index, name }] : [];
    });
  }, [numbered, language, lines]);

  async function copy() {
    const ok = await copyTextAsync(text);
    setFeedback(ok ? 'Copied' : 'Copy failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFeedback('Copy'), 1700);
  }

  return (
    <div className="lib-code">
      <div className="lib-code-tools">
        <span className="lib-code-label">{label}</span>
        {functions.length > 1 && (
          <ReleaseMenu label="Jump to function" hideLabel placeholder="Jump to function" value=""
            options={functions.map(({ name, index }) => ({ value: String(index), label: name + ' · ' + (index + 1) }))}
            onChange={row => {
              const source = pre.current;
              const line = source?.querySelectorAll<HTMLElement>('.lib-line')[Number(row)];
              if (source && line) source.scrollTop = Math.max(0, line.offsetTop - 10);
            }} />
        )}
        {numbered && <button type="button" aria-pressed={wrap} onClick={() => setWrap(value => !value)}>
          Wrap lines
        </button>}
        {actions}
        <button type="button" className="copy" onClick={copy}>
          <i aria-hidden="true" className={feedback === 'Copied' ? 'fa-solid fa-check' : 'fa-regular fa-copy'} />
          <span aria-live="polite">{feedback}</span>
        </button>
      </div>
      <pre ref={pre} aria-label={label} tabIndex={0} className={numbered ? 'lib-numbered' + (wrap ? ' lib-wrap' : '') : ''}>
        <code>{colored.map((line, i) => (
          <span className="lib-line" key={i} data-line={i + 1}>{line}{i + 1 < lines.length && '\n'}</span>
        ))}</code>
      </pre>
    </div>
  );
}
