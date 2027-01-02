import { LIBS, type Lib } from './data';
import { ecosystemOf } from './libraryOrigins';
import type { GraphData } from './api/graph';

export type AskMode = 'chat' | 'docs' | 'find' | 'connections' | 'security' | 'examples' | 'navigate' | 'repository' | 'chart';
export type RecordSummary = {
  id: string; library: string; port: string; severity: string; summary: string;
  affectedVersions: string; status: string; fixedIn: string | null; hasScopeNote: boolean;
};

export const destinations = [
  ['Home', '/', 'house', 'home|catalog|collection'],
  ['Explore', '/explore', 'diagram-project', 'explore|graph|map'],
  ['Parity', '/parity', 'scale-balanced', 'parity|comparison|mismatches'],
  ['Security', '/security', 'shield-halved', 'security|advisories'],
  ['Releases', '/releases', 'tag', 'releases?|versions?|changelogs?'],
  ['How-to', '/howto', 'book-open', 'how[ -]?to|guide|getting started'],
  ['API gaps', '/parity/gaps', 'code-compare', 'gaps|coverage'],
  ['Go Repository', '/repository', 'box-open', 'go repository|repository|registry|go proxy|goproxy'],
  ['Git', '/git', 'code-branch', 'git|source code|browse source'],
  ['Developers', '/developers', 'code', 'developers?|rest api|mcp|contribut(e|ions?)'],
  ['FAQ', '/faq', 'circle-question', 'faq|frequently asked questions'],
  ['AI', '/ai', 'robot', 'ai|methodology'],
  ['About', '/about', 'circle-info', 'about'],
] as const;

export function slug(id: string) {
  return id === 'socket.io' ? 'socketio' : id;
}

export function docsLink(id: string, path: string) {
  return '/lib/' + encodeURIComponent(slug(id)) + '#doc/' + encodeURIComponent(path);
}

const normalize = (q: string) => q.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Match task wording to the catalog's short descriptions, e.g. parsing CSV.
function words(value: string) {
  return normalize(value).split(' ').filter(Boolean)
    .filter(token => !/^(a|an|the|with|for|from|using|to|in|my|of|and)$/.test(token))
    .map(token => token.replace(/^(pars|read|writ|convert|format|validat|serializ|compress|generat|render)(?:es?|ing|ers?)$/, '$1'));
}

const catalog = LIBS.map(lib => ({
  lib,
  names: [...new Set([lib.name, lib.id, lib.node.split('/').at(-1) || lib.name].map(normalize))],
  summary: normalize([lib.pkg, lib.node, lib.tagline, ...lib.tags, ecosystemOf(lib)].join(' ')),
}));
export function namedLibrary(text: string) {
  const q = ' ' + normalize(text) + ' ';
  let best: Lib | undefined;
  let length = 0;
  for (const { lib, names } of catalog) {
    for (const name of names) {
      if (name.length > length && q.includes(' ' + name + ' ')) {
        length = name.length;
        best = lib;
      }
    }
  }
  return best;
}

export function matchesFor(query: string) {
  const terms = words(query);
  if (!terms.length) return LIBS;
  return catalog.map(({ lib, names, summary }) => {
    const weights = terms.map(word => names.includes(word) ? 9
      : names.some(n => n.startsWith(word)) ? 6
      : names.some(n => n.includes(word)) ? 4 : summary.includes(word) ? 2 : 0);
    if (query.trim().toLowerCase() === lib.pkg.toLowerCase()) return { lib, score: 1000 };
    return { lib, score: weights.includes(0) ? 0 : weights.reduce<number>((sum, num) => sum + num, 0) };
  }).filter(row => row.score > 0).sort((a, b) => b.score - a.score).map(row => row.lib);
}

export function rootPackage(graph: GraphData, id: string) {
  return graph.packages.filter(p => slug(p.library) === id)
    .sort((a, b) => a.importPath.length - b.importPath.length)[0];
}

// Direct lookups use the same website data as the linked page. Leave questions
// asking for reasoning or a custom implementation to the conversation.
export function shortcut(question: string, focus?: Lib): { mode: AskMode; query: string; lib?: Lib } | null {
  if (question.includes('\n')) return null;
  const text = question.trim().replace(/[?!]+$/, '');
  const explicit = text.match(/^\/(find|security|connections|graph|chart|repo|docs|examples|go)\b\s*(.*)$/i);
  const lib = namedLibrary(text) || focus;
  if (explicit) {
    const command = explicit[1].toLowerCase();
    const query = explicit[2].trim();
    if (command === 'repo') return { mode: 'repository', query, lib: query ? namedLibrary(query) : focus };
    if (command === 'chart') return { mode: 'chart', query };
    if (command === 'graph') return { mode: 'connections', query, lib };
    if (command === 'find') return { mode: 'find', query };
    if (command === 'docs') return { mode: 'docs', query, lib: focus };
    return { mode: command === 'go' ? 'navigate' : command as AskMode, query, lib };
  }
  // Only intercept simple lookups. Free-form analysis, filters and comparisons
  // should reach the model so it can compose multiple tools and explain them.
  const chart = text.match(/^(?:(?:show|make|draw)(?: me)? (?:a )?)?(?:chart|graph|plot) (?:of )?(?:the )?(libraries|packages|(?:api )?symbols)(?: by (ecosystem|library))?$/i);
  if (chart && !(chart[1].toLowerCase() === 'libraries' && chart[2]?.toLowerCase() === 'library')) {
    return { mode: 'chart', query: [chart[1], chart[2]].filter(Boolean).join(' by ') };
  }
  const repo = text.match(/^(?:show|view|find)(?: me)? (?:the )?(?:(.+?) (?:git )?repo(?:sitory)?|(?:git )?repo(?:sitory)? for (.+))$/i);
  const name = (repo?.[1] ?? repo?.[2])?.toLowerCase();
  const entry = name && LIBS.find(item => [item.id, item.pkg, item.name.toLowerCase()].includes(slug(name)));
  if (entry) return { mode: 'repository', query: '', lib: entry };
  if (/^(?:show|open|find|view)\b.*\b(?:quick start|examples?)$/i.test(text) && lib) return { mode: 'examples', query: '', lib };
  if (/^(?:open|go to|take me to|navigate to|where (?:can i find|is))\b/i.test(text)) {
    const page = destinations.find(([, , , terms]) => new RegExp('\\b(' + terms + ')\\b', 'i').test(text));
    if (page || lib) return { mode: 'navigate', query: text, lib };
  }
  if (/\b(?:security (?:issues?|reports?|findings?|notes?)|cves?|vulnerabilit(?:y|ies)|advisories|security)\b/i.test(text)) {
    return { mode: 'security', query: '', lib };
  }
  if (/\b(?:and (?:explain|show|compare|chart|list|graph|tell|plot|include)|by ecosystem|by symbol count)\b/i.test(text)) return null;
  const lookup = text.match(/^(?:find|search(?: for)?|show me|list|look up)\s+(?:the\s+)?(?:go\s+)?(?:libraries|library|packages?|modules?|a (?:library|package))\s*(?:for |to |about |that )?(.*)$/i);
  if (lookup && !/^(?:connected|related|imported|used)\b/i.test(lookup[1])) return { mode: 'find', query: lookup[1], lib: undefined };
  const docs = text.match(/^(?:(?:search|find|show|look up)(?: me)? (?:the )?)?(?:docs?|documentation|api reference)(?: for| on| about)?\s+(.+)$/i);
  if (docs) return { mode: 'docs', query: docs[1], lib: focus };
  if (lib && !/\b(?:between|and|explain|why|compare)\b/i.test(text) && /^(?:show|list|view|what|which|explore)\b.*\b(?:neighbors?|connected|connections?|dependencies|imports?|(?:package |dependency )?graph)\b/i.test(text)) {
    return { mode: 'connections', query: text.match(/goported\.com\/[\w./-]+/)?.[0] ?? '', lib };
  }
  return null;
}
