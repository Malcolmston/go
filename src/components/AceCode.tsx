'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Ace } from 'ace-builds';
import { copyTextAsync } from 'go-ui';
import { ReleaseMenu } from './ReleaseMenu';

// Load only the syntax rules the reader needs. The example is selectable HTML,
// so Ace never owns the page's keyboard navigation, focus or scroll position.
const modes = {
  batchfile: () => import('ace-builds/src-noconflict/mode-batchfile'),
  csharp: () => import('ace-builds/src-noconflict/mode-csharp'),
  css: () => import('ace-builds/src-noconflict/mode-css'),
  diff: () => import('ace-builds/src-noconflict/mode-diff'),
  dockerfile: () => import('ace-builds/src-noconflict/mode-dockerfile'),
  gitignore: () => import('ace-builds/src-noconflict/mode-gitignore'),
  graphqlschema: () => import('ace-builds/src-noconflict/mode-graphqlschema'),
  handlebars: () => import('ace-builds/src-noconflict/mode-handlebars'),
  ini: () => import('ace-builds/src-noconflict/mode-ini'),
  json: () => import('ace-builds/src-noconflict/mode-json'),
  json5: () => import('ace-builds/src-noconflict/mode-json5'),
  jsx: () => import('ace-builds/src-noconflict/mode-jsx'),
  kotlin: () => import('ace-builds/src-noconflict/mode-kotlin'),
  less: () => import('ace-builds/src-noconflict/mode-less'),
  lua: () => import('ace-builds/src-noconflict/mode-lua'),
  makefile: () => import('ace-builds/src-noconflict/mode-makefile'),
  perl: () => import('ace-builds/src-noconflict/mode-perl'),
  php: () => import('ace-builds/src-noconflict/mode-php'),
  powershell: () => import('ace-builds/src-noconflict/mode-powershell'),
  properties: () => import('ace-builds/src-noconflict/mode-properties'),
  protobuf: () => import('ace-builds/src-noconflict/mode-protobuf'),
  scala: () => import('ace-builds/src-noconflict/mode-scala'),
  scss: () => import('ace-builds/src-noconflict/mode-scss'),
  swift: () => import('ace-builds/src-noconflict/mode-swift'),
  toml: () => import('ace-builds/src-noconflict/mode-toml'),
  tsx: () => import('ace-builds/src-noconflict/mode-tsx'),
  typescript: () => import('ace-builds/src-noconflict/mode-typescript'),
  xml: () => import('ace-builds/src-noconflict/mode-xml'),
  yaml: () => import('ace-builds/src-noconflict/mode-yaml'),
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
type Syntax = Language | 'go-module';

export function syntaxFor(language: Language, name: string): Syntax {
  return language === 'golang' && /(?:^|\/)go\.(?:mod|sum|work(?:\.sum)?)(?:$| · )/i.test(name)
    ? 'go-module' : language;
}

export async function loadAceMode(language: Syntax): Promise<Ace.SyntaxMode> {
  const ace = await import('ace-builds');
  if (language === 'go-module') {
    // Ace has no Go manifest mode. Keep paths, versions and checksums intact
    // instead of interpreting them as Go arithmetic and identifiers.
    const { Tokenizer } = ace.require('ace/tokenizer');
    const tokenizer: Ace.Tokenizer = new Tokenizer({ start: [
      { token: 'comment', regex: /\/\/.*$/ },
      { token: 'keyword', regex: /(?:module|go|toolchain|godebug|require|replace|exclude|retract|tool|ignore|use)\b|=>/ },
      { token: 'constant.numeric', regex: /(?:go|v)?\d+\.[^\s()]+/ },
      { token: 'string', regex: /h1:\S+|"[^"]*"|\x60[^\x60]*\x60/ },
      { token: 'variable', regex: /[^\s()]+/ },
    ] });
    // Give each session its own mode so switching files cannot change the
    // tokenizer of another editor or the built-in plain text mode.
    const { Mode } = ace.require('ace/mode/text');
    return Object.assign(new Mode(), {
      $id: 'ace/mode/go-module', lineCommentStart: '//', getTokenizer: () => tokenizer,
    });
  }
  await modes[language]();
  const { Mode } = ace.require('ace/mode/' + language);
  return new Mode();
}

// Generated files can be small in bytes yet contain hundreds of thousands of
// lines or tokens. Keep all source selectable and copyable even at these limits.
const maxRows = 8192;
const maxLineLength = 4096;
const maxTokens = 20000;

function highlight(lines: string[], tokenizer: Ace.Tokenizer): ReactNode[] {
  let state: string | string[] = 'start';
  let remaining = maxTokens;
  return lines.map(line => {
    if (line.length > maxLineLength || remaining <= 0) {
      state = 'start';
      return line;
    }
    const next = tokenizer.getLineTokens(line, state);
    state = next.state;
    remaining -= next.tokens.length;
    if (remaining < 0) return line;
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
  const syntax = syntaxFor(language, label);
  const [mode, setMode] = useState<{ syntax: Syntax; tokenizer: Ace.Tokenizer }>();
  const [wrap, setWrap] = useState(false);
  const [feedback, setFeedback] = useState('Copy');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pre = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (numbered && typeof window.matchMedia === 'function') setWrap(window.matchMedia('(max-width: 640px)').matches);
  }, [numbered]);
  const lines = useMemo(() => {
    const rows = text.replace(/\r?\n$/, '').split(/\r?\n/, maxRows + 1);
    return rows.length > maxRows ? null : rows;
  }, [text]);
  const plain = !lines || syntax === 'text' || (lines.length === 1 && lines[0].length > maxLineLength);
  useEffect(() => {
    if (plain) return;
    let active = true;
    loadAceMode(syntax)
      .then(next => { if (active) setMode({ syntax, tokenizer: next.getTokenizer() }); })
      .catch(() => { /* Plain source remains readable if a syntax chunk is offline. */ });
    return () => { active = false; };
  }, [syntax, plain]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const colored = useMemo(() => {
    if (plain || !lines || mode?.syntax !== syntax) return lines;
    try { return highlight(lines, mode.tokenizer); }
    catch { return lines; }
  }, [syntax, lines, mode, plain]);

  const functions = useMemo(() => {
    if (!numbered || syntax !== 'golang' || !lines || lines.length < 40) return [];
    return lines.flatMap((line, index) => {
      const name = /^func (?:\([^)]+\) )?(\w+)/.exec(line)?.[1];
      return name ? [{ index, name }] : [];
    });
  }, [numbered, syntax, lines]);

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
        <code>{colored ? colored.map((line, i) => (
          <span className="lib-line" key={i} data-line={i + 1}>{line}{i + 1 < colored.length && '\n'}</span>
        )) : <span className="lib-line">{text}</span>}</code>
      </pre>
    </div>
  );
}
