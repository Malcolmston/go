'use client';

import { useChat } from '@ai-sdk/react';
import { isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AskTools, Spotlight, LibraryRoutes, modes, useGraph, type OpenTool } from './AskTools';
import { docsLink, slug, shortcut, type AskMode, type RecordSummary } from '../askIndex';
import { repoKey } from '../parityLookup';
import { DocumentationSearch } from './DocumentationAsk';
import { copyTextAsync } from 'go-ui';
import { ReleaseMenu } from './ReleaseMenu';
import { ecosystemOf, groupByOrigin } from '../libraryOrigins';
import { LIBS } from '../data';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AceCode, type Language } from './AceCode';

// Ask — the AI assistant tab. Chats with /api/chat, which grounds answers in
// the build-generated symbol corpus and cites in-site deep links. Answers and
// the links they cite are surfaced so users can jump straight to the source.

interface ToolHit {
  name: string;
  kind: string;
  library: string;
  package: string;
  url: string;
}

// Each set includes a small, concrete question that works without extra input.
const suggestions = [
  [
    ['fa-route', 'Routing', 'How do I add middleware to an Express route?'],
    ['fa-key', 'Authentication', 'How do I sign a JWT?'],
    ['fa-diagram-project', 'Graph', 'How are Express and Morgan connected?'],
    ['fa-table', 'Data', 'How do I read a CSV and group rows with pandas in Go?'],
  ],
  [
    ['fa-code', 'HTML', 'How do I extract links from HTML with cheerio?'],
    ['fa-database', 'Storage', 'How do I cache a JSON response in Redis?'],
    ['fa-code-compare', 'Migration', 'What changes when I port an Axios request to Go?'],
    ['fa-image', 'Images', 'How do I make a thumbnail with sharp?'],
  ],
];
const focusedSuggestions = [
  [
    ['fa-box', 'Install', 'How do I install this library and import it in Go?'],
    ['fa-terminal', 'Quick start', 'Show me a complete example I can run.'],
    ['fa-diagram-project', 'Graph', 'What packages connect to this library and how?'],
    ['fa-flask', 'Testing', 'How can I test a small example with go test?'],
  ],
  [
    ['fa-book-open', 'Reference', 'Which functions or types should I learn first?'],
    ['fa-circle-exclamation', 'Errors', 'How do I handle errors in a typical example?'],
    ['fa-code', 'Integration', 'How would I use this library in a Go web service?'],
    ['fa-arrows-left-right', 'Comparison', 'When would I use the Go standard library instead?'],
  ],
];

const libraryOptions = [
  { value: '', label: 'All libraries' },
  ...groupByOrigin(LIBS, ecosystemOf).flatMap(([origin, libraries]) =>
    libraries.map(({ id, name }) => ({ value: id, label: name, origin }))
      .sort((a, b) => a.label.localeCompare(b.label, 'en'))),
];

function AssistantMark() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
      <path d="M11 3h18a9 9 0 0 1 9 9v12a9 9 0 0 1-9 9H17l-8 5a1 1 0 0 1-1.5-.9v-4.8A9 9 0 0 1 2 24V12a9 9 0 0 1 9-9Z" />
      <path d="m11 13 6 5-6 5m10 0h8" stroke="var(--portal-primary-text)" fill="none"
        strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CopyAnswer({ text }: { text: string }) {
  const [result, setResult] = useState('');
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(''), 2500);
    return () => window.clearTimeout(timer);
  }, [result]);

  async function copy() {
    setResult(await copyTextAsync(text) ? 'Copied' : 'Copy failed');
  }

  return <button type="button" className="ask-message-action" onClick={copy} aria-live="polite">
    <i className="fa-regular fa-copy" aria-hidden="true" /> {result || 'Copy answer'}
  </button>;
}

const languages: Record<string, Language> = {
  go: 'golang', golang: 'golang', sh: 'sh', shell: 'sh', bash: 'sh',
  js: 'javascript', javascript: 'javascript', ts: 'javascript', typescript: 'javascript',
  json: 'javascript', python: 'python', py: 'python', sql: 'sql', html: 'html',
  java: 'java', rust: 'rust', ruby: 'ruby', elixir: 'elixir', c: 'c_cpp', cpp: 'c_cpp',
};

// Markdown wraps fenced and indented code in <pre><code>. Replace the whole
// block so Ace's copy button stays outside the code and inline spans stay inline.
function CodeFence({ children }: { children?: ReactNode }) {
  if (!isValidElement<{ className?: string; children?: ReactNode }>(children) ||
      typeof children.props.children !== 'string') return <pre>{children}</pre>;
  const text = children.props.children.replace(/\n$/, '');
  const syntax = /language-([\w+-]+)/.exec(children.props.className || '')?.[1].toLowerCase();
  const looksLikeGo = /^\s*(?:package\s+\w+|func\s+\w*[(]|import\s+["(]|(?:fmt|log)\.\w+\()|:=/m.test(text);
  const language = syntax && Object.hasOwn(languages, syntax) ? languages[syntax]
    : !syntax && looksLikeGo ? 'golang' : 'text';
  return <AceCode text={text} language={language} label={language === 'golang' ? 'Go' : syntax || 'Code'} />;
}

// Some answers put simple HTML links in Markdown tables. Recover only local
// anchors with a plain-text label. Leave all other HTML inert, and keep code
// examples verbatim. The result goes through the normal Markdown URL handler.
type MarkdownPart = { type: string; value?: string; children?: MarkdownPart[]; url?: string };
function localCitations() {
  function visit(node: MarkdownPart) {
    const parts = node.children;
    if (!parts || node.type === 'link' || node.type === 'linkReference') return;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.type !== 'html') {
        visit(part);
        continue;
      }
      const match = /^<a\s+href=(["'])((?:https?:\/\/(?:www\.)?goported\.com)?\/[a-z0-9][\w./#?%&=+~-]*)\1\s*>$/i.exec(part.value ?? '');
      if (match && parts[i + 1]?.type === 'text' && parts[i + 2]?.type === 'html'
          && /^<\/a>$/i.test(parts[i + 2].value ?? '')) {
        parts.splice(i, 3, { type: 'link', url: match[2].replaceAll('&amp;', '&'), children: [parts[i + 1]] });
      }
    }
  }
  return visit;
}

// The model sometimes treats a Go module as a web page. Link a known
// module to its overview, and a package to its API section.
function citationHref(href: string) {
  const path = href.replace(/^(?:https?:\/\/)?(?:www\.)?goported\.com(?=\/)/i, '');
  if (path.startsWith('//')) return href;
  const match = /^\/([\w.-]+)(?:\/([^?#]+?))?\/?([?#].*)?$/.exec(path);
  if (!match) return path;
  const id = slug(match[1].toLowerCase());
  const lib = LIBS.find(l => l.id === id);
  if (!lib) return path;
  return match[2] ? docsLink(id, lib.pkg + '/' + match[2]) : '/lib/' + id + (match[3] ?? '');
}

// Render an assistant message as Markdown (GFM: tables, code, lists, links).
// Links get the ask-link style; external ones open in a new tab.
function AnswerMarkdown({ text }: { text: string }) {
  return (
    <div className="ask-md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, localCitations]}
        components={{
          pre: CodeFence,
          a: ({ href, children }) => {
            const url = citationHref(href ?? '');
            const external = /^https?:\/\//.test(url);
            return (
              <a
                className="ask-link"
                href={url}
                {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}

// A message part, narrowed to just the fields this view reads. The AI SDK types
// message parts as a wide union keyed by the tool name, so this describes the
// shape we actually consume instead of casting the union away.
interface ToolPart {
  type: string;
  state?: string;
  output?: unknown;
}

// isToolHit validates a single tool-output record before it is rendered: the
// output crosses a network boundary, so its shape is not guaranteed by types.
function isToolHit(value: unknown): value is ToolHit {
  if (typeof value !== 'object' || value === null) return false;
  const h = value as Record<string, unknown>;
  return (
    typeof h.url === 'string' && h.url.startsWith('/lib/') &&
    typeof h.name === 'string' &&
    typeof h.kind === 'string' &&
    typeof h.library === 'string'
  );
}

// Package-qualified links avoid collisions such as New in two subpackages.
function sourceLink(hit: ToolHit) {
  const [page, anchor] = hit.url.split('#');
  return typeof hit.package === 'string' && hit.package && anchor?.startsWith('sym-')
    ? page + '#doc/' + encodeURIComponent(hit.package) + '/' + anchor
    : hit.url;
}

const toolLabels: Record<string, [string, string]> = {
  'tool-findLibraries': ['fa-cubes', 'Looking through the catalog…'],
  'tool-getConnections': ['fa-diagram-project', 'Tracing package connections…'],
  'tool-searchSymbols': ['fa-magnifying-glass', 'Searching the API…'],
  'tool-getExample': ['fa-code', 'Retrieving an example…'],
  'tool-getSecurityNotes': ['fa-shield-halved', 'Checking recorded security findings…'],
  'tool-searchPastAnswers': ['fa-clock-rotate-left', 'Checking past answers…'],
  'tool-runCode': ['fa-play', 'Running code in a sandbox…'],
};

// Collect the searchSymbols results a message produced, deduped by url.
export function messageSources(parts: readonly ToolPart[]): ToolHit[] {
  const out: ToolHit[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    if (p.type !== 'tool-searchSymbols' || p.state !== 'output-available') continue;
    if (!Array.isArray(p.output)) continue;
    for (const h of p.output) {
      if (!isToolHit(h)) continue;
      const href = sourceLink(h);
      if (seen.has(href)) continue;
      seen.add(href);
      out.push(h);
    }
  }
  return out;
}

function answerError(message: string) {
  if (/rate[_ ]limited|too many requests/i.test(message)) {
    return 'Requests are rate limited. Try again in a minute or search the docs.';
  }
  if (/request_too_large|invalid_messages/.test(message)) {
    return 'Try a shorter question or start a new chat.';
  }
  return 'Try again or look up a package in the documentation.';
}

function LookupResult({ parts, retry }: { parts: readonly ToolPart[]; retry?: () => void }) {
  const example = parts.findLast(p => p.type === 'tool-getExample' && p.state === 'output-available');
  const result = example?.output as { found?: boolean; library?: string; code?: string; truncated?: boolean } | undefined;
  const lib = result?.found && LIBS.find(l => l.id === result.library);
  const code = lib && !result?.truncated && typeof result?.code === 'string' && result.code.trim();
  return <div className="ask-md">
    <p>{lib && code ? 'The assistant stopped after looking up the example. Here is the published ' + lib.name + ' program.'
      : 'The assistant finished without a written answer.'}</p>
    {lib && code && <AceCode language={lib.tool ? 'sh' : 'golang'} text={code} label={lib.tool ? 'Shell' : 'Go'} />}
    {retry && <button type="button" className="answer-action" onClick={retry}>Try again</button>}
  </div>;
}

function ToolLinks({ parts, open }: { parts: readonly ToolPart[]; open: OpenTool }) {
  const links = new Map<string, string>();
  for (const part of parts) {
    if (part.state !== 'output-available' ||
        !['tool-getConnections', 'tool-findLibraries', 'tool-getSecurityNotes', 'tool-getExample'].includes(part.type)) continue;
    const values = Array.isArray(part.output) ? part.output : [part.output];
    for (const value of values) {
      if (!value || typeof value !== 'object') continue;
      const result = value as Record<string, unknown>;
      const label = String(result.name || result.library || 'Library');
      if (typeof result.url === 'string' && /^\/(?:lib\/|security(?:\?|$))/.test(result.url)) {
        links.set(result.url, part.type === 'tool-getSecurityNotes' ? 'Report · ' + result.id :
          part.type === 'tool-getExample' ? 'Open example' : label);
      }
      if (part.type === 'tool-getConnections' && result.found && typeof result.package === 'string') {
        links.set('map:' + result.package, 'Inspect ' + result.package.replace('goported.com/', ''));
      }
    }
  }
  if (!links.size) return null;
  return <div className="ask-route-actions">{Array.from(links, ([url, label]) =>
    url.startsWith('map:') ? <button key={url} onClick={() => open('connections', undefined, url.slice(4))}>{label}</button> :
      <Link key={url} href={url}>{label} ↗</Link>)}</div>;
}

export function Ask({ aiEnabled = true, records = [] }: { aiEnabled?: boolean; records?: RecordSummary[] } = {}) {
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AskMode>(aiEnabled ? 'chat' : 'docs');
  const [initial, setInitial] = useState('');
  const [requestedDocs, setRequestedDocs] = useState({ value: '', revision: 0 });
  const [visitedDocs, setVisitedDocs] = useState(!aiEnabled);
  const graph = useGraph();
  const [libraryId, setLibraryId] = useState('');
  const [ideaSet, setIdeaSet] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const latestQuestion = useRef<HTMLDivElement>(null);
  const { messages, sendMessage, setMessages, status, error, regenerate, stop, clearError } = useChat();
  const busy = status === 'submitted' || status === 'streaming';
  const chatting = mode === 'chat' && messages.length > 0;
  const library = LIBS.find(lib => lib.id === libraryId);
  const ideas = library ? focusedSuggestions : suggestions;
  const questionId = messages.findLast(message => message.role === 'user')?.id;

  // Move to each new question once. Streaming text should never pull a reader away.
  useEffect(() => {
    if (questionId) latestQuestion.current?.scrollIntoView?.({ block: 'nearest' });
  }, [questionId]);

  const open: OpenTool = (next, lib, query = '') => {
    const target = next === 'chat' && !aiEnabled ? 'docs' : next;
    if (lib) setLibraryId(lib.id);
    if (next === 'find' && query && !lib) setLibraryId('');
    setMode(target);
    setInitial(query);
    setIdeaSet(0);
    if (target === 'docs') {
      setVisitedDocs(true);
      if (query) setRequestedDocs(prev => ({ value: query, revision: prev.revision + 1 }));
    }
    if (target === 'chat') {
      if (query) setInput(value => value.trim() ? value.trimEnd() + '\n' + query : query);
      requestAnimationFrame(() => field.current?.focus());
    }
  };

  function send(text: string, fromStarter = false) {
    const question = text.trim();
    if (!question || busy) return;
    clearError();
    const direct = !fromStarter && shortcut(question, library);
    if (direct) {
      open(direct.mode, direct.lib, direct.query);
      setInput('');
      return;
    }
    // The same context is visible in the conversation and on the wire.
    const context = library ? `I'm using ${library.name} (${library.pkg}).\n\n` : '';
    sendMessage({ text: context + question });
    if (!fromStarter) setInput('');
    field.current?.focus({ preventScroll: true });
  }

  function edit(question: string) {
    setInput(current => current.trim() ? current.trimEnd() + '\n' + question : question);
    field.current?.focus();
  }

  function openDocs() {
    open('docs');
  }
  function reset() {
    clearError();
    setMessages([]);
    setInput('');
    setLibraryId('');
    setIdeaSet(0);
    field.current?.focus();
  }

  return (
    <section className="view active answers-view ask-page" id="view-ask" data-conversation={chatting}>
      <header className="ask-heading">
        <h1><AssistantMark /> Ask GoPorted</h1>
        <div className="ask-focus">
          {!library && <i className="fa-solid fa-layer-group" aria-hidden="true" />}
          <ReleaseMenu label="Library focus" hideLabel value={libraryId} options={libraryOptions}
            onChange={value => {
              setLibraryId(value);
              setIdeaSet(0);
              setInitial('');
              setRequestedDocs({ value: '', revision: 0 });
            }} />
        </div>
      </header>
      <nav className="ask-modes" aria-label="Ask tools">
        {modes.filter(([id]) => id !== 'chat' || aiEnabled).map(([id, label, icon]) => (
          <button key={id} type="button" aria-pressed={mode === id} onClick={() => open(id)}>
            <i className={icon} aria-hidden="true" />{label}
          </button>
        ))}
      </nav>
      {visitedDocs && <div hidden={mode !== 'docs'}>
        <DocumentationSearch key={libraryId + '-' + requestedDocs.revision} initial={requestedDocs.value}
          library={library && repoKey(library)} active={mode === 'docs'} />
      </div>}
      <AskTools key={[mode, libraryId, initial].join(':')} mode={mode} chat={aiEnabled}
        graph={graph} records={records} open={open} library={library} initial={initial} />
      <div hidden={mode !== 'chat'}>
        <div className="answer-log" role="log" aria-live="polite" aria-label="Conversation">
          {messages.map((message) => {
            const isUser = message.role === 'user';
            const sources = !isUser ? messageSources(message.parts as readonly ToolPart[]) : [];
            const complete = !busy || message !== messages.at(-1);
            const answer = !isUser && complete
              ? message.parts.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n\n') : '';
            return (
              <div key={message.id} ref={message.id === questionId ? latestQuestion : null}
                className={`ask-msg ask-msg-${isUser ? 'user' : 'ai'}`}>
                <div className="ask-role">
                  {isUser ? 'You' : <><AssistantMark /> GoPorted</>}
                  {answer && <CopyAnswer text={answer} />}
                </div>
                <div className="ask-body">
                  {message.parts.map((part, i) => {
                    if (part.type === 'text') {
                      return isUser
                        ? <div key={i} className="ask-user-text">{part.text}</div>
                        : <AnswerMarkdown key={i} text={part.text} />;
                    }
                    if (complete ||
                        !('state' in part) || !['input-streaming', 'input-available'].includes(part.state ?? '') ||
                        !Object.hasOwn(toolLabels, part.type)) return null;
                    const [icon, label] = toolLabels[part.type];
                    return (
                      <div key={i} className="ask-tool muted">
                        <i className={'fa-solid ' + icon} aria-hidden="true" /> {label}
                      </div>
                    );
                  })}

                  {!isUser && complete && !answer.trim() && !error &&
                    <LookupResult parts={message.parts as readonly ToolPart[]}
                      retry={!busy && message === messages.at(-1) ? () => regenerate() : undefined} />}
                  {!isUser && !complete && !message.parts.some(part => (part.type === 'text' && part.text) ||
                    (part.type.startsWith('tool-') && 'state' in part && String(part.state).startsWith('input-'))) &&
                    <div className="ask-tool muted" role="status">Preparing an answer…</div>}
                  {!isUser && complete && <ToolLinks parts={message.parts} open={open} />}
                  {sources.length > 0 && (
                    <div className="ask-sources">
                      <div className="ask-sources-h muted">API references</div>
                      <ul>
                        {sources.map((h) => (
                          <li key={sourceLink(h)}>
                            <a className="ask-link" href={sourceLink(h)}>
                              {h.name}
                            </a>{' '}
                            <span className="muted">
                              {h.kind} · {typeof h.package === 'string' && h.package || h.library}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {busy && messages[messages.length - 1]?.role === 'user' && (
            <div className="ask-msg ask-msg-ai">
              <div className="ask-role"><AssistantMark /> GoPorted</div>
              <div className="ask-body">
                Looking up your question…
              </div>
            </div>
          )}

          {error && (
            <div className="ask-error" role="alert">
              <b>The assistant couldn&apos;t answer.</b>{' '}
              <span className="muted">{answerError(error.message)}</span>
              <div className="ask-error-actions">
                <button type="button" className="answer-action" onClick={() => regenerate()}>Try again</button>
                <button type="button" className="answer-action" onClick={openDocs}>Search docs instead</button>
                <button type="button" className="answer-action" onClick={() => clearError()}>Dismiss</button>
              </div>
            </div>
          )}
        </div>

        <div className="ask-composer">
          <form className="ask-compose" onSubmit={event => {
            event.preventDefault();
            send(input);
          }}>
            <textarea
              ref={field}
              value={input}
              rows={2}
              onChange={event => setInput(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  send(input);
                }
              }}
              placeholder={library ? `Ask about ${library.name} in Go…`
                : messages.length ? 'Ask a follow-up question…' : 'What are you building? Ask about a library, a package connection or your Go code…'}
              aria-label="Ask the go assistant"
            />
            <div className="ask-actions">
              <button type="button" className="ask-navigate" onClick={() => open('navigate', library)}>
                <i className="fa-solid fa-location-arrow" aria-hidden="true" /> Go to a page
              </button>
              {busy && <button className="btn" type="button" onClick={() => stop()}>Stop</button>}
              <button className="btn primary" type="submit" disabled={busy || !input.trim()}>
                {busy ? 'Sending…' : 'Send'} <i className="fa-solid fa-arrow-up" aria-hidden="true" />
              </button>
            </div>
          </form>
          <div className="ask-meta">
            {chatting && <button className="answer-action ask-reset" type="button" disabled={busy} onClick={reset}>
              <i className="fa-solid fa-plus" aria-hidden="true" /> New chat
            </button>}
            <span className="answer-disclaimer">
              AI can make mistakes. Verify answers in the{' '}
              <Link href={library ? '/lib/' + library.id + '#doc/' + encodeURIComponent(library.pkg) : '/explore'}>
                {library ? library.name + ' docs' : 'library docs'}
              </Link>.
            </span>
            <span className="ask-keys"><kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line</span>
          </div>
        </div>

        {library && <LibraryRoutes library={library} />}
        {mode === 'chat' && !messages.length && !error && (
          <div className="ask-launch">
          <section className="ask-starters" aria-labelledby="ask-ideas-title">
            <div className="ask-starter-head">
              <h2 id="ask-ideas-title">{library ? 'Try ' + library.name : 'Start with a question'}</h2>
              <button type="button" className="answer-action" disabled={busy}
                onClick={() => setIdeaSet(index => (index + 1) % ideas.length)}>
                <i className="fa-solid fa-shuffle" aria-hidden="true" /> More ideas
              </button>
            </div>
            <ul aria-live="polite">
              {ideas[ideaSet].map(([icon, topic, question]) => (
                <li key={question}>
                  <button className="ask-suggestion" type="button" onClick={() => send(question, true)}
                    disabled={busy} aria-label={question}>
                    <span className="ask-topic-icon"><i className={'fa-solid ' + icon} aria-hidden="true" /></span>
                    <span className="sr-only">{topic}</span>
                    <span className="ask-question">{question}</span>
                    <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                  </button>
                  <button className="ask-edit" type="button" aria-label={'Edit question: ' + question}
                    title="Add to draft" onClick={() => edit(question)}>
                    <i className="fa-solid fa-pen" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <Spotlight graph={graph} library={library} open={open} />
          </div>
        )}
      </div>
    </section>
  );
}
