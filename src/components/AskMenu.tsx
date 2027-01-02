'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { Lib } from '../data';

// Prompts stay editable. Choosing a tool does not submit or discard a draft.
export function AskMenu({ library, aiEnabled, onChoose }: { library?: Lib; aiEnabled: boolean; onChoose: (text: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [above, setAbove] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const name = library?.name ?? 'Express';
  const prompts = [
    ['diagram-project', 'Package graph', 'Show package connections for ' + name],
    ['chart-bar', 'Catalog chart', 'Chart libraries by ecosystem'],
    ['code-branch', 'Repository', 'Show the ' + name + ' repository'],
    ['book-open', 'API search', library ? 'Find docs for ' + library.pkg : 'Find docs for Listen'],
    ['code', 'Code example', 'Show ' + name + ' examples'],
    ['scale-balanced', 'Parity report', aiEnabled ? 'How close is ' + name + ' to the original in parity tests?' : 'Open parity for ' + name],
  ];

  useEffect(() => {
    if (!expanded) return;
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setExpanded(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setExpanded(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [expanded]);

  return <div className="ask-picker" ref={root}>
    <button type="button" ref={trigger} className="ask-pick" aria-label="Tools" title="Tools"
      aria-expanded={expanded} aria-controls={expanded ? id : undefined}
      onClick={event => {
        const bounds = event.currentTarget.getBoundingClientRect();
        setAbove(bounds.top - 75 > window.innerHeight - bounds.bottom);
        setExpanded(!expanded);
      }}>
      <i aria-hidden="true" className="fa-solid fa-sliders" /><span>Tools</span>
    </button>
    {expanded && <div className="ask-presets" id={id} data-above={above} role="group" aria-label="Insert a question">
      <strong>Insert a question</strong>
      {prompts.map(([icon, label, prompt]) =>
        <button key={label} type="button" onClick={() => { setExpanded(false); onChoose(prompt); }}>
          <i aria-hidden="true" className={'fa-solid fa-' + icon} /> {label}
        </button>)}
    </div>}
  </div>;
}
