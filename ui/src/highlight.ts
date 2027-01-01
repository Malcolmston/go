// Minimal dependency-free highlighter. Escape source before inserting our
// own fixed token spans; never run highlighting regexes over generated markup.
export function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// The first alternative recognizes only the exact, intentionally pre-baked
// comment marker. Its content is always escaped; stray tags remain text.
const TOKENS = /<span class="tok-c">([\s\S]*?)<\/span>|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'|`[^`]*`|\b(?:func|package|import|return|const|var|if|else|for|range|type|struct|interface|map|chan|go|defer|nil|any|require|new|string|break|case|continue|default|fallthrough|goto|select|switch|true|false|bool|byte|rune|u?int(?:8|16|32|64)?|float(?:32|64)|complex(?:64|128)|error|uintptr)\b|\b(?:0[xX][\da-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b/g;

export function hi(src: unknown): string {
  const text = String(src ?? '');
  let out = '';
  let end = 0;
  for (const match of text.matchAll(TOKENS)) {
    const index = match.index;
    const token = match[0];
    out += esc(text.slice(end, index));
    const kind = match[1] !== undefined || token.startsWith('//') || token.startsWith('/*')
      ? 'c'
      : /^["'`]/.test(token)
        ? 's'
        : /^\d/.test(token) ? 'n' : 'k';
    out += `<span class="tok-${kind}">${esc(match[1] ?? token)}</span>`;
    end = index + token.length;
  }
  return out + esc(text.slice(end));
}

export const hx = (hex: string, a: string): string => hex + a;

// ghrepo derives the repo name from the URL, tolerating slash and .git suffixes.
export const ghrepo = (l: { repo: string }): string =>
  (l.repo.replace(/\/+$/, '').split('/').pop() ?? '').replace(/\.git$/, '');
