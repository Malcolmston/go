// Shared theme key across every malcolmston.github.io site, so the light/dark
// choice follows the visitor from one library's page to the next.
export const THEME_KEY = 'mgo-theme';
export type Theme = 'light' | 'dark';

export function getStoredTheme(): Theme | null {
  try {
    const theme = localStorage.getItem(THEME_KEY);
    return theme === 'light' || theme === 'dark' ? theme : null;
  } catch {
    // localStorage can be unavailable during SSR or disabled in the browser.
    return null;
  }
}

export function systemTheme(): Theme {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches
      ? 'light'
      : 'dark';
  } catch {
    return 'dark';
  }
}

export function resolveTheme(): Theme {
  return getStoredTheme() ?? systemTheme();
}

function applyTheme(theme: Theme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

export function applyStoredTheme(): void {
  applyTheme(resolveTheme());
}

export function setStoredTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Still apply the explicit choice if storage is blocked.
  }
  applyTheme(theme);
}

// Intentionally self-contained: Next.js can run this before hydration, when
// module functions are unavailable. Keep the resolution order in sync with
// resolveTheme() (valid explicit preference, system preference, then dark).
export const THEME_BOOTSTRAP = `(function(){var t;try{t=localStorage.getItem(${JSON.stringify(THEME_KEY)});}catch(e){}if(t!=='light'&&t!=='dark'){t='dark';try{if(typeof matchMedia==='function'&&matchMedia('(prefers-color-scheme: light)').matches)t='light';}catch(e){}}document.documentElement.setAttribute('data-theme',t);})();`;
