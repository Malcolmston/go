'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

export type ReleaseOption = { value: string; label: string; count?: number };

interface Props {
  label: string;
  value: string;
  options: ReleaseOption[];
  onChange: (value: string) => void;
}

export function Chevron() {
  return (
    <svg className="release-chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
      <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Select-only combobox. Focus stays on the trigger while arrows and typeahead
// preview an option. Only a click, Enter or Space commits the new filter.
export function ReleaseMenu({ label, value, options, onChange }: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const search = useRef({ text: '', time: 0 });
  const selected = options.findIndex(item => item.value === value);
  const [active, setActive] = useState<number | null>(null);
  const open = active !== null;

  function choose(index: number) {
    onChange(options[index].value);
    setActive(null);
    trigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!open) {
      search.current.text = '';
      return;
    }
    const outside = (event: PointerEvent) => {
      if (!trigger.current?.parentElement?.contains(event.target as Node)) setActive(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    function position() {
      const panel = menu.current;
      const anchor = trigger.current?.getBoundingClientRect();
      if (!anchor || !panel) return;
      const below = window.innerHeight - anchor.bottom - 16;
      const above = anchor.top - 16;
      const up = below < Math.min(320, panel.scrollHeight) && above > below;
      panel.dataset.side = up ? 'above' : 'below';
      panel.style.maxHeight = Math.max(64, Math.min(320, up ? above : below)) + 'px';
    }
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (active !== null) menu.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.nativeEvent.isComposing) return;
    const { key } = event;
    if (key === 'Tab') { setActive(null); return; }
    if (key === 'Escape' && !open) return;
    if (key === 'Escape') setActive(null);
    else if (key === 'Enter' || key === ' ') {
      if (active === null) setActive(selected);
      else choose(active);
    } else if (key === 'ArrowDown') setActive(active === null ? selected : Math.min(options.length - 1, active + 1));
    else if (key === 'ArrowUp') setActive(active === null ? selected : Math.max(0, active - 1));
    else if (key === 'Home') setActive(0);
    else if (key === 'End') setActive(options.length - 1);
    else if (key.length === 1) {
      const now = Date.now();
      const char = key.toLowerCase();
      const prefix = now - search.current.time < 700 ? search.current.text : '';
      const text = prefix === char ? char : prefix + char;
      search.current = { text, time: now };
      const start = (active ?? selected) + (text.length === 1 ? 1 : 0);
      for (let offset = 0; offset < options.length; offset++) {
        const index = (start + offset) % options.length;
        if (options[index].label.toLowerCase().startsWith(text)) { setActive(index); break; }
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <div className="release-menu">
      <label id={id + '-label'} htmlFor={id}>{label}</label>
      <button type="button" role="combobox" className="release-trigger" ref={trigger}
        id={id} aria-labelledby={id + '-label'} aria-expanded={open} aria-haspopup="listbox"
        aria-controls={open ? id + '-list' : undefined}
        aria-activedescendant={open ? id + '-' + active : undefined}
        onClick={() => setActive(open ? null : selected)} onBlur={() => setActive(null)} onKeyDown={keyDown}>
        <span>{options[selected].label}</span>
        <Chevron />
      </button>
      {open && (
        <ul ref={menu} role="listbox" id={id + '-list'} aria-labelledby={id + '-label'}
          onMouseDown={event => event.preventDefault()}>
          {options.map((item, index) => (
            <li key={item.value} id={id + '-' + index} role="option" aria-selected={index === selected}
              data-active={index === active} onClick={() => choose(index)}>
              <span>{item.label}</span>
              {item.count !== undefined && <small aria-hidden="true">{item.count}</small>}
              <i aria-hidden="true" className="fa-solid fa-check" />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
