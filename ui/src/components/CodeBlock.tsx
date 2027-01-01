'use client';

import { useEffect, useRef, useState } from 'react';
import { copyTextAsync } from '../clipboard';

export interface CodeBlockProps {
  html?: string;
  text?: string;
  lang?: string;
}

// CodeBlock renders a glass "code card". `html` is pre-highlighted markup
// (from hi()); pass plain text via `text` for shell snippets.
export function CodeBlock({ html, text, lang = 'go' }: CodeBlockProps) {
  const codeRef = useRef<HTMLElement>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const copyVersion = useRef(0);

  useEffect(() => () => {
    // Ignore in-flight copies and cancel feedback when the card unmounts.
    copyVersion.current++;
    clearTimeout(resetTimer.current);
  }, []);

  const copy = async () => {
    const el = codeRef.current;
    if (!el) return;
    const version = ++copyVersion.current;
    clearTimeout(resetTimer.current);
    setCopyState('idle');
    const copied = await copyTextAsync(el.textContent ?? '');
    if (copyVersion.current !== version) return;
    setCopyState(copied ? 'copied' : 'failed');
    resetTimer.current = setTimeout(() => setCopyState('idle'), 1400);
  };
  return (
    <div className="code">
      <div className="code-hd">
        <span className="dots"><i /><i /><i /></span>
        <span className="lang">{lang}</span>
        <button className="copy" type="button" onClick={copy} aria-live="polite">
          {copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy'}
        </button>
      </div>
      <pre>
        <code ref={codeRef} dangerouslySetInnerHTML={html ? { __html: html } : undefined}>
          {html ? undefined : text}
        </code>
      </pre>
    </div>
  );
}
