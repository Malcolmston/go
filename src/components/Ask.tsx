'use client';

import { useChat } from '@ai-sdk/react';
import { isValidElement, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { DocumentationSearch } from './DocumentationAsk';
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

const SUGGESTIONS = [
  ['fa-route', 'Express', 'How do I add middleware to an Express route?'],
  ['fa-tower-broadcast', 'WebSockets', 'Which library handles WebSockets?'],
  ['fa-key', 'Authentication', 'How do I sign a JWT?'],
  ['fa-code', 'HTML', 'How can I parse HTML in Go?'],
];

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

// Render an assistant message as Markdown (GFM: tables, code, lists, links).
// Links get the ask-link style; external ones open in a new tab.
function AnswerMarkdown({ text }: { text: string }) {
  return (
    <div className="ask-md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: CodeFence,
          a: ({ href, children }) => {
            const url = href ?? '';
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

export function Ask() {
  const [input, setInput] = useState('');
  const [docs, setDocs] = useState(false);
  const [visitedDocs, setVisitedDocs] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const { messages, sendMessage, setMessages, status, error, regenerate, stop, clearError } = useChat();
  const busy = status === 'submitted' || status === 'streaming';

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    clearError();
    sendMessage({ text: t });
    setInput('');
    field.current?.focus({ preventScroll: true });
  };

  const openDocs = () => {
    setVisitedDocs(true);
    setDocs(true);
  };
  const reset = () => {
    clearError();
    setMessages([]);
    setInput('');
    field.current?.focus();
  };
  const chatting = !docs && messages.length > 0;

  return (
    <section className="view active answers-view ask-page" id="view-ask" data-conversation={chatting}>
      <header className="ask-heading">
        <h1>
          <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor"
            strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M11 5h18a8 8 0 0 1 8 8v10a8 8 0 0 1-8 8H17l-9 6v-6.6A8 8 0 0 1 3 23V13a8 8 0 0 1 8-8Z" />
            <path d="m12 14 5 4-5 4m10 0h6" />
          </svg>
          Ask GoPorted
        </h1>
        {!chatting && <p>Get a Go example or look up an API across {LIBS.length} libraries.</p>}
      </header>

      <div className="ask-toolbar">
        <div className="ask-modes" role="group" aria-label="Answer mode">
          <button type="button" aria-pressed={!docs} onClick={() => setDocs(false)}>
            <i className="fa-regular fa-comment" aria-hidden="true" /> Ask AI
          </button>
          <button type="button" aria-pressed={docs} onClick={openDocs}>
            <i className="fa-solid fa-magnifying-glass" aria-hidden="true" /> Search docs
          </button>
        </div>
        {chatting && <button className="answer-action ask-reset" type="button" disabled={busy} onClick={reset}>
          <i className="fa-solid fa-plus" aria-hidden="true" /> New chat
        </button>}
      </div>
      {visitedDocs && <div hidden={!docs}><DocumentationSearch /></div>}
      <div hidden={docs}>
        <div className="answer-log" role="log" aria-live="polite" aria-label="Conversation">
          {messages.map((message) => {
            const isUser = message.role === 'user';
            const sources = !isUser ? messageSources(message.parts as readonly ToolPart[]) : [];
            return (
              <div key={message.id} className={`ask-msg ask-msg-${isUser ? 'user' : 'ai'}`}>
                <div className="ask-role">{isUser ? 'You' : 'GoPorted'}</div>
                <div className="ask-body">
                  {message.parts.map((part, i) => {
                    if (part.type === 'text') {
                      return isUser
                        ? <div key={i} className="ask-user-text">{part.text}</div>
                        : <AnswerMarkdown key={i} text={part.text} />;
                    }
                    if (!busy || message !== messages[messages.length - 1] ||
                        !('state' in part) || !['input-streaming', 'input-available'].includes(part.state ?? '') ||
                        !Object.hasOwn(toolLabels, part.type)) return null;
                    const [icon, label] = toolLabels[part.type];
                    return (
                      <div key={i} className="ask-tool muted">
                        <i className={'fa-solid ' + icon} aria-hidden="true" /> {label}
                      </div>
                    );
                  })}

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
              <div className="ask-role">GoPorted</div>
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
            placeholder={messages.length ? 'Ask a follow-up question…' : 'What would you like to build in Go?'}
            aria-label="Ask the go assistant"
          />
          <div className="ask-actions">
            <span><kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line</span>
            {busy && <button className="btn" type="button" onClick={() => stop()}>Stop</button>}
            <button className="btn primary" type="submit" disabled={busy || !input.trim()}>
              {busy ? 'Sending…' : 'Send'} <i className="fa-solid fa-arrow-up" aria-hidden="true" />
            </button>
          </div>
        </form>

        {!messages.length && !error && (
          <section className="ask-starters">
            <h2>Try a question</h2>
            <div>
              {SUGGESTIONS.map(([icon, topic, question]) => (
                <button key={question} type="button" onClick={() => send(question)} disabled={busy} aria-label={question}>
                  <span><i className={'fa-solid ' + icon} aria-hidden="true" />{topic}</span>
                  <strong>{question}</strong>
                  <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}
        <p className="answer-disclaimer">AI answers can contain mistakes. Verify code against the{' '}
          <Link href="/explore">library docs</Link>.
        </p>
      </div>
    </section>
  );
}
