'use client';

import { useState, useEffect } from 'react';
import { resolveTheme, setStoredTheme, THEME_KEY, type Theme } from '../theme';

// ThemeToggle flips the shared light/dark choice and persists it so the
// preference follows the visitor across every malcolmston.github.io site.
export function ThemeToggle() {
  // Render 'dark' on the server (and for the first client paint) so SSR/SSG
  // markup is deterministic and hydration matches; the effect below then syncs
  // to whatever the pre-hydration inline script actually set on <html>.
  const [theme, setTheme] = useState<Theme>('dark');
  useEffect(() => {
    const current = document.documentElement.getAttribute('data-theme');
    const initial = current === 'light' || current === 'dark' ? current : resolveTheme();
    setTheme(initial);
    document.documentElement.setAttribute('data-theme', initial);

    // A storage event fires in other tabs, not the tab that wrote the value.
    // Sync here without writing it back and triggering a cross-tab feedback loop.
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_KEY && event.key !== null) return;
      const next = resolveTheme();
      document.documentElement.setAttribute('data-theme', next);
      setTheme(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const next = theme === 'dark' ? 'light' : 'dark';
  const toggle = () => {
    setTheme(next);
    setStoredTheme(next);
  };
  return (
    <button className="iconbtn" type="button" onClick={toggle} aria-label={`Toggle colour theme (currently ${theme})`} title={`Switch to ${next} theme`}>
      <i className={theme === 'dark' ? 'fa-solid fa-moon' : 'fa-solid fa-sun'} aria-hidden="true" />
    </button>
  );
}
