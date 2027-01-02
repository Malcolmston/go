'use client';

import { useChat } from '@ai-sdk/react';
import { isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { AskTools, useGraph, type OpenTool } from './AskTools';
import { docsLink, namedLibrary, slug, shortcut, type AskMode, type RecordSummary } from '../askIndex';
import { repoKey } from '../parityLookup';
import { InlineDocs } from './InlineDocs';
import { copyTextAsync } from 'go-ui';
import { ReleaseMenu } from './ReleaseMenu';
import { ecosystemOf, groupByOrigin } from '../libraryOrigins';
import { LIBS, type Lib } from '../data';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AceCode, type Language } from './AceCode';

// Ask combines local lookups with /api/chat, which grounds answers in
// the build-generated symbol corpus and cites in-site deep links. Answers and
// the links they cite are surfaced so users can jump straight to the source.

interface ToolHit {
  name: string;
  kind: string;
  library: string;
  package: string;
  url: string;
}

// Suggestions fill the single composer so a reader can tailor the question first.
const suggestions = [
  [
    ['fa-code', 'How do I add middleware to an Express route?'],
    ['fa-magnifying-glass', 'Find a library for parsing CSV'],
    ['fa-diagram-project', 'Show the package connections for Express'],
  ],
  [
    ['fa-code', 'How do I extract links from HTML with cheerio?'],
    ['fa-book-open', 'Find docs for ReadFile'],
    ['fa-code-compare', 'What changes when I port an Axios request to Go?'],
  ],
];
const focusedSuggestions = [
  [
    ['fa-box', 'How do I install this library and import it in Go?'],
    ['fa-terminal', 'Show me a complete example I can run.'],
    ['fa-diagram-project', 'Show package connections'],
  ],
  [
    ['fa-book-open', 'Which functions or types should I learn first?'],
    ['fa-code', 'How would I use this library in a Go web service?'],
    ['fa-flask', 'How can I test a small example with go test?'],
  ],
];
const indexSuggestions = [
  [
    ['fa-book-open', 'Find docs for ReadFile'],
    ['fa-code', 'Show Express examples'],
    ['fa-diagram-project', 'Show the package connections for Express'],
  ],
  [
    ['fa-book-open', 'Find docs for Listen'],
    ['fa-code', 'Show Axios examples'],
    ['fa-magnifying-glass', 'Find a library for parsing CSV'],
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
    <svg width="44" height="44" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 12 4 24l12 12M32 12l12 12-12 12" />
        <path d="m28 6-8 36" opacity=".7" />
      </g>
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
  js: 'javascript', javascript: 'javascript', ts: 'typescript', typescript: 'typescript', yaml: 'yaml', yml: 'yaml',
  json: 'json', python: 'python', py: 'python', sql: 'sql', html: 'html',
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

type Lookup = {
  role: 'lookup';
  id: string;
  position: number;
  question: string;
  mode: AskMode;
  query: string;
  library?: Lib;
};

const actions = {
  find: 'Find libraries', docs: 'Look up documentation', connections: 'Show connections',
  security: 'Show published reports', examples: 'Show an example', navigate: 'Find a page', chat: 'Ask GoPorted',
};

export function Ask({ aiEnabled = true, records = [] }: { aiEnabled?: boolean; records?: RecordSummary[] } = {}) {
  const [input, setInput] = useState('');
  const [libraryId, setLibraryId] = useState('');
  const [ideaSet, setIdeaSet] = useState(0);
  const [lookups, setLookups] = useState<Lookup[]>([]);
  const field = useRef<HTMLTextAreaElement>(null);
  const latestQuestion = useRef<HTMLDivElement>(null);
  const previous = useRef<{ question: string; library?: Lib } | undefined>(undefined);
  const { messages, sendMessage, setMessages, status, error, regenerate, stop, clearError } = useChat();
  const busy = status === 'submitted' || status === 'streaming';
  const chatting = Boolean(messages.length || lookups.length || error || busy);
  const library = LIBS.find(lib => lib.id === libraryId);
  const ideas = !aiEnabled ? indexSuggestions : library ? focusedSuggestions : suggestions;
  const graph = useGraph(lookups.some(item => item.mode === 'find' || item.mode === 'connections'));

  // Keep direct lookups in reading order. Their results stay local and are
  // never appended to the model's request body or sent to another model.
  const timeline: (typeof messages[number] | Lookup)[] = [...messages];
  lookups.forEach((lookup, i) => timeline.splice(lookup.position + i, 0, lookup));
  const questionId = timeline.findLast(item => item.role === 'user' || item.role === 'lookup')?.id;
  useEffect(() => {
    if (questionId) latestQuestion.current?.scrollIntoView?.({ block: 'start' });
  }, [questionId]);

  function lookup(mode: AskMode, query: string, scope?: Lib, question?: string) {
    const label = question || [actions[mode], query || scope?.name].filter(Boolean).join(' · ');
    setLookups(items => [...items, { role: 'lookup', id: 'lookup-' + items.length,
      position: messages.length, mode, query, library: scope, question: label }]);
  }

  function draft(question: string) {
    setInput(current => current.trim() ? current.trimEnd() + '\n' + question : question);
    field.current?.focus();
  }

  const open: OpenTool = (mode, scope, query = '') => {
    if (mode === 'chat') {
      if (scope) setLibraryId(scope.id);
      draft(query);
      return;
    }
    lookup(mode, query, scope);
  };

  function send() {
    const question = input.trim();
    if (!question || busy) return;
    clearError();
    // Keep a reference like “that example” tied to its library without
    // copying local results into the chat transport. Explicit choices win.
    const last = timeline.at(-1);
    const followUp = last?.role === 'lookup' && last.library &&
      /\b(it|its|this|that|these|those|the example|the library|the package)\b/i.test(question) &&
      !namedLibrary(question) ? last.library : undefined;
    const scope = library ?? followUp;
    const direct = shortcut(question, scope);
    if (direct) {
      lookup(direct.mode, direct.query, direct.lib, question);
    } else if (!aiEnabled) {
      lookup('docs', question, scope, question);
    } else {
      previous.current = { question, library: scope };
      const context = scope ? "I'm using " + scope.name + ' (' + scope.pkg + ').\n\n' : '';
      sendMessage({ text: context + question });
    }
    setInput('');
    field.current?.focus({ preventScroll: true });
  }

  function openDocs() {
    const request = previous.current;
    if (!request) return;
    clearError();
    lookup('docs', request.question, request.library);
  }

  function reset() {
    clearError();
    setMessages([]);
    setLookups([]);
    previous.current = undefined;
    setInput('');
    setLibraryId('');
    setIdeaSet(0);
    field.current?.focus();
  }

  return (
    <section className="view active answers-view ask-page" id="view-ask" data-conversation={chatting}>
      <header className="ask-heading">
        <h1><AssistantMark />{chatting ? 'Ask GoPorted' : aiEnabled ? 'What are you building?' : 'What are you looking for?'}</h1>
        {chatting && <button className="ask-new-chat" type="button" disabled={busy} onClick={reset}>
          <i className="fa-solid fa-plus" aria-hidden="true" /> New chat
        </button>}
      </header>
      <div className="answer-log" role="log" aria-live="polite" aria-label="Conversation">
        {timeline.map(message => {
          if (message.role === 'lookup') {
            return <div key={message.id} className="ask-lookup">
              <div ref={message.id === questionId ? latestQuestion : null} className="ask-msg ask-msg-user">
                <div className="sr-only">You</div>
                <div className="ask-body"><div className="ask-user-text">{message.question}</div></div>
              </div>
              <div className="ask-msg ask-msg-ai">
                <div className="ask-role"><AssistantMark /> GoPorted</div>
                <div className="ask-body">
                  {message.mode === 'docs' ? <InlineDocs query={message.query} library={message.library && repoKey(message.library)} />
                    : <AskTools mode={message.mode} initial={message.query} graph={graph} library={message.library}
                        open={open} chat={aiEnabled} records={records} />}
                </div>
              </div>
            </div>;
          }
          const isUser = message.role === 'user';
          const sources = !isUser ? messageSources(message.parts as readonly ToolPart[]) : [];
          const complete = !busy || message !== messages.at(-1);
          const answer = !isUser && complete
            ? message.parts.flatMap(part => part.type === 'text' ? [part.text] : []).join('\n\n') : '';
          return (
            <div key={message.id} ref={message.id === questionId ? latestQuestion : null}
              className={`ask-msg ask-msg-${isUser ? 'user' : 'ai'}`}>
              <div className={isUser ? 'sr-only' : 'ask-role'}>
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
                    retry={!busy && message === timeline.at(-1) ? () => regenerate() : undefined} />}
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
                {answer && !busy && !error && message === timeline.at(-1) &&
                  <button type="button" className="ask-message-action ask-retry" onClick={() => regenerate()}>
                    <i className="fa-solid fa-rotate-right" aria-hidden="true" /> Try again
                  </button>}
              </div>
            </div>
          );
        })}

        {busy && messages[messages.length - 1]?.role === 'user' && (
          <div className="ask-msg ask-msg-ai">
            <div className="ask-role"><AssistantMark /> GoPorted</div>
            <div className="ask-body" role="status">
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
              {previous.current && <button type="button" className="answer-action" onClick={openDocs}>Search docs instead</button>}
              <button type="button" className="answer-action" onClick={() => clearError()}>Dismiss</button>
            </div>
          </div>
        )}
      </div>

      <div className="ask-composer">
        <form className="ask-compose" onSubmit={event => { event.preventDefault(); send(); }}>
          <textarea
            ref={field}
            value={input}
            rows={2}
            onChange={event => setInput(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send();
              }
            }}
            placeholder={library ? 'Ask about ' + library.name + '…' : chatting ? 'Ask a follow-up…' :
              aiEnabled ? 'Ask about Go code, libraries, or docs…' : 'Search packages, examples, or API symbols…'}
            aria-label="Ask the go assistant"
            aria-describedby="ask-instructions"
          />
          <div className="ask-actions">
            <div className="ask-focus">
              {!library && <i className="fa-solid fa-layer-group" aria-hidden="true" />}
              <ReleaseMenu label="Library focus" hideLabel value={libraryId} options={libraryOptions}
                onChange={value => { setLibraryId(value); setIdeaSet(0); }} />
            </div>
            {busy ? <button className="ask-send" type="button" onClick={() => stop()} aria-label="Stop" title="Stop generating">
              <i className="fa-solid fa-stop" aria-hidden="true" />
            </button> : <button className="ask-send" type="submit" disabled={!input.trim()} aria-label="Send" title="Send question">
              <i className="fa-solid fa-arrow-up" aria-hidden="true" />
            </button>}
          </div>
        </form>
        <span className="sr-only" id="ask-instructions">Enter to send. Shift and Enter for a new line.</span>
        {(chatting || library) && <div className="ask-meta">
          {aiEnabled && chatting && 'AI can make mistakes. '}
          <Link href={library ? docsLink(library.id, library.pkg) : '/explore'}>
            {library ? library.name + ' docs' : 'Browse the library docs'}
          </Link>
        </div>}
      </div>
      {!chatting && <section className="ask-starters" aria-label="Suggested questions">
        <div className="ask-starter-head">
          <span>Try a question</span>
          <button type="button" className="ask-more" onClick={() => setIdeaSet(i => (i + 1) % ideas.length)}>
            <i className="fa-solid fa-shuffle" aria-hidden="true" /> More ideas
          </button>
        </div>
        <ul aria-live="polite">
          {ideas[ideaSet].map(([icon, question]) => (
            <li key={question}>
              <button className="ask-suggestion" type="button" onClick={() => draft(question)}>
                <i className={'fa-solid ' + icon} aria-hidden="true" />
                <span>{question}</span>
                <i className="fa-solid fa-arrow-up-long" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </section>}
    </section>
  );
}
