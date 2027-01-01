'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { LibraryMark } from './LibraryMark';
import { EcosystemIcon } from './EcosystemIcon';
import './ReleaseMenu.css';

export type ReleaseOption = { value: string; label: string; count?: number; origin?: string };

interface Props {
  label: string;
  value: string;
  options: readonly ReleaseOption[];
  onChange: (value: string) => void;
  id?: string;
  className?: string;
  disabled?: boolean;
  hideLabel?: boolean;
  ecosystem?: boolean;
  placeholder?: string;
}

export function Chevron() {
  return (
    <svg className="release-chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
      <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// The list floats outside scrollable tables and editors. Keep it anchored and
// within the visible viewport, including while the mobile keyboard is up.
function positionList(anchor: DOMRect, panel: HTMLUListElement) {
  const viewport = window.visualViewport;
  const x = (viewport?.offsetLeft ?? 0) + 10;
  const y = (viewport?.offsetTop ?? 0) + 10;
  const width = (viewport?.width ?? window.innerWidth) - 20;
  const height = (viewport?.height ?? window.innerHeight) - 20;
  panel.style.minWidth = Math.min(width, Math.max(216, anchor.width)) + 'px';
  panel.style.maxWidth = Math.min(width, Math.max(360, anchor.width)) + 'px';
  panel.style.left = Math.max(x, Math.min(anchor.left, x + width - panel.offsetWidth)) + 'px';
  const above = anchor.top - y - 6;
  const below = y + height - anchor.bottom - 6;
  const up = below < Math.min(320, panel.scrollHeight + 2) && above > below;
  panel.dataset.side = up ? 'above' : 'below';
  panel.style.maxHeight = Math.min(height, 320, Math.max(48, up ? above : below)) + 'px';
  const top = up ? anchor.top - 6 - panel.offsetHeight : anchor.bottom + 6;
  panel.style.top = Math.max(y, Math.min(top, y + height - panel.offsetHeight)) + 'px';
}

// Select-only combobox. Focus stays on the trigger while arrows and typeahead
// preview an option. Only a click, Enter or Space commits the new filter.
export function ReleaseMenu({
  id: providedId, label, value, options, onChange, className, disabled, ecosystem, hideLabel, placeholder,
}: Props) {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const search = useRef({ text: '', time: 0 });
  const selected = options.findIndex(item => item.value === value);
  const [cursor, setCursor] = useState<number | null>(null);
  const inactive = disabled || !options.length;
  const active = cursor === null || inactive ? null : Math.min(cursor, options.length - 1);
  const open = active !== null;
  const currentOrigin = options[selected]?.origin;
  const current = options[selected]?.label ?? placeholder ?? label;

  function choose(index: number) {
    setCursor(null);
    trigger.current?.focus({ preventScroll: true });
    onChange(options[index].value);
  }

  useEffect(() => {
    if (!open) {
      search.current.text = '';
      return;
    }
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!trigger.current?.parentElement?.contains(target) && !menu.current?.contains(target)) setCursor(null);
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
      if (anchor.bottom < 0 || anchor.top > window.innerHeight) { setCursor(null); return; }
      positionList(anchor, panel);
    }
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    window.visualViewport?.addEventListener('resize', position);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      window.visualViewport?.removeEventListener('resize', position);
    };
  }, [open, options.length]);

  useLayoutEffect(() => {
    if (active !== null) menu.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (inactive || event.metaKey || event.ctrlKey || event.altKey || event.nativeEvent.isComposing) return;
    const { key } = event;
    if (key === 'Tab') { setCursor(null); return; }
    if (key === 'Escape' && !open) return;
    if (key === 'Escape') setCursor(null);
    else if (key === 'Enter' || key === ' ') {
      if (active === null) setCursor(Math.max(selected, 0));
      else choose(active);
    } else if (key === 'ArrowDown') setCursor(active === null ? Math.max(selected, 0) : Math.min(options.length - 1, active + 1));
    else if (key === 'ArrowUp') setCursor(active === null ? (selected < 0 ? options.length - 1 : selected) : Math.max(0, active - 1));
    else if (key === 'Home') setCursor(0);
    else if (key === 'End') setCursor(options.length - 1);
    else if (key.length === 1) {
      const now = Date.now();
      const char = key.toLowerCase();
      const prefix = now - search.current.time < 700 ? search.current.text : '';
      const text = prefix === char ? char : prefix + char;
      search.current = { text, time: now };
      const start = Math.max(0, (active ?? selected) + (text.length === 1 ? 1 : 0));
      for (let offset = 0; offset < options.length; offset++) {
        const index = (start + offset) % options.length;
        if (options[index].label.toLowerCase().startsWith(text)) { setCursor(index); break; }
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <div className={className ? 'release-menu ' + className : 'release-menu'}>
      {!hideLabel && <label htmlFor={id}>{label}</label>}
      <button type="button" role="combobox" className="release-trigger" ref={trigger} disabled={inactive}
        id={id} aria-label={label} aria-expanded={open} aria-haspopup="listbox"
        aria-controls={open ? id + '-list' : undefined}
        aria-activedescendant={open ? id + '-' + active : undefined}
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          setCursor(open ? null : Math.max(selected, 0));
        }} onBlur={() => setCursor(null)} onKeyDown={keyDown}>
        {ecosystem && <EcosystemIcon name={current} />}
        {currentOrigin && <LibraryMark id={value} origin={currentOrigin} />}
        <span className="release-choice">{current}</span>
        <Chevron />
      </button>
      {open && createPortal(
        <ul className="release-options" ref={menu} role="listbox" id={id + '-list'} aria-label={label}
          onMouseDown={event => event.preventDefault()}>
          {options.map((item, index) => (
            <li key={item.value} id={id + '-' + index} role="option" aria-selected={index === selected}
              data-active={index === active} data-origin={item.origin}
              data-first-origin={item.origin && options[index - 1]?.origin !== item.origin ? true : undefined} onClick={() => choose(index)}>
              {ecosystem && <EcosystemIcon name={item.label} />}
              {item.origin && <LibraryMark id={item.value} origin={item.origin} />}
              <span className="release-choice">{item.label}</span>
              {item.origin && <small aria-hidden="true" className="release-option-origin"><EcosystemIcon name={item.origin} />{item.origin}</small>}
              {item.count !== undefined && <small aria-hidden="true">{item.count}</small>}
              <i aria-hidden="true" className="fa-solid fa-check" />
            </li>
          ))}
        </ul>,
        document.body,
      )}
    </div>
  );
}
