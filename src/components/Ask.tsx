'use client';

import { useChat } from '@ai-sdk/react';
import { isValidElement, useState, type ReactNode } from 'react';
import Link from 'next/link';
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
  'How do I parse a URL in Express?',
  'Which library handles WebSockets?',
  'How do I sign a JWT?',
  'Where is the HTML parser?',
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

export function Ask() {
  const [input, setInput] = useState('');
  const { messages, sendMessage, status, error, regenerate, stop, clearError } = useChat();
  const busy = status === 'submitted' || status === 'streaming';

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    clearError();
    sendMessage({ text: t });
    setInput('');
  };

  return (
    <section className="view active answers-view" id="view-ask">
      <header className="portal-page-head">
        <h1>Ask the Go assistant</h1>
        <p className="lead">Ask how a library works or describe what you want to build.
          The assistant can look up the Go API and find runnable examples.</p>
      </header>

      <div className="answer-log" role="log" aria-live="polite" aria-label="Conversation">
        {messages.map((message) => {
          const isUser = message.role === 'user';
          const sources = !isUser ? messageSources(message.parts as readonly ToolPart[]) : [];
          return (
            <div key={message.id} className={`ask-msg ask-msg-${isUser ? 'user' : 'ai'}`}>
              <div className="ask-role">{isUser ? 'You' : 'Assistant'}</div>
              <div className="ask-body">
                {message.parts.map((part, i) => {
                  if (part.type === 'text') {
                    return <AnswerMarkdown key={`${message.id}-${i}`} text={part.text} />;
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
            <div className="ask-role">Assistant</div>
            <div className="ask-body">
              Looking up your question…
            </div>
          </div>
        )}

        {error && (
          <div className="ask-error" role="alert">
            <b>The assistant couldn&apos;t answer.</b>{' '}
            <span className="muted">{error.message || 'The request failed.'}</span>
            <div className="ask-error-actions">
              <button type="button" className="answer-action" onClick={() => regenerate()}>Try again</button>
              <button type="button" className="answer-action" onClick={() => clearError()}>Dismiss</button>
            </div>
          </div>
        )}
      </div>

      <form className="answer-form answer-composer" onSubmit={event => {
        event.preventDefault();
        send(input);
      }}>
        <textarea
          value={input}
          rows={2}
          onChange={event => setInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send(input);
            }
          }}
          placeholder={messages.length ? 'Ask a follow-up question' : 'How can I register an Express route?'}
          aria-label="Ask the go assistant"
        />
        <button className="btn primary" type="submit" disabled={busy || !input.trim()}>
          {busy ? 'Sending…' : 'Send'}
        </button>
        {busy && <button className="btn" type="button" onClick={() => stop()}>Stop</button>}
      </form>
      <p className="answer-context">Enter sends your question. Shift + Enter adds a line.</p>

      {!messages.length && (
        <section className="answer-questions">
          <h2>Try a question</h2>
          <div>
            {SUGGESTIONS.map(suggestion => (
              <button key={suggestion} type="button" onClick={() => send(suggestion)} disabled={busy}>
                {suggestion}<i className="fa-solid fa-arrow-right" aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      )}
      <p className="answer-disclaimer">
        AI answers can contain mistakes. Check the linked API references and
        <Link href="/ai"> how the project verifies examples</Link>.
      </p>
    </section>
  );
}
