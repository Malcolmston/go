import { GO_GIT } from './services';
import { LIBS, type Lib } from './data';
import { ecosystemOf } from './libraryOrigins';
import type { GraphData, GraphPackage } from './api/graph';

export type AskMode = 'chat' | 'docs' | 'find' | 'connections' | 'security' | 'examples' | 'navigate';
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
  ['Git', GO_GIT + '/', 'code-branch', 'git|git server'],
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

export function packageLinks(graph: GraphData, root: GraphPackage) {
  const packages = new Map(graph.packages.map(p => [p.id, p]));
  const result = new Map<string, { pkg: GraphPackage; label: string; rank: number }>();
  for (const edge of graph.edges) {
    const from = edge.source === root.id;
    if (!from && edge.target !== root.id) continue;
    const pkg = packages.get(from ? edge.target : edge.source);
    if (!pkg || pkg.id === root.id) continue;
    const link = {
      import: { label: from ? 'Imports' : 'Imported by', rank: from ? 0 : 1 },
      reference: { label: from ? 'References' : 'Referenced by', rank: from ? 2 : 3 },
      'shared-upstream': { label: 'Shared upstream', rank: 4 },
      'same-library': { label: 'Same library', rank: 5 },
    }[edge.kind];
    if (!link) continue;
    const rank = link.rank + (pkg.library === root.library ? 10 : 0);
    if ((result.get(pkg.id)?.rank ?? Infinity) > rank) result.set(pkg.id, { pkg, label: link.label, rank });
  }
  return [...result.values()].sort((a, b) => a.rank - b.rank || a.pkg.importPath.localeCompare(b.pkg.importPath, 'en'));
}

// Direct lookups use the same website data as the linked page. Leave questions
// asking for reasoning or a custom implementation to the conversation.
export function shortcut(question: string, focus?: Lib): { mode: AskMode; query: string; lib?: Lib } | null {
  if (question.includes('\n')) return null;
  const text = question.trim().replace(/[?!]+$/, '');
  const explicit = text.match(/^\/(find|security|connections|docs|examples|go)\b\s*(.*)$/i);
  const lib = namedLibrary(text) || focus;
  if (explicit) {
    const command = explicit[1].toLowerCase();
    const query = explicit[2].trim();
    if (command === 'find') return { mode: 'find', query };
    if (command === 'docs') return { mode: 'docs', query, lib: focus };
    return { mode: command === 'go' ? 'navigate' : command as AskMode, query, lib };
  }
  if (/^(?:show|open|find|view)\b.*\b(?:quick start|examples?)$/i.test(text) && lib) return { mode: 'examples', query: '', lib };
  if (/^(?:open|go to|take me to|navigate to|where (?:can i find|is))\b/i.test(text)) {
    const page = destinations.find(([, , , terms]) => new RegExp('\\b(' + terms + ')\\b', 'i').test(text));
    if (page || lib) return { mode: 'navigate', query: text, lib };
  }
  if (/\b(?:security (?:issues?|reports?|findings?|notes?)|cves?|vulnerabilit(?:y|ies)|advisories|security)\b/i.test(text)) {
    return { mode: 'security', query: '', lib };
  }
  const lookup = text.match(/^(?:find|search(?: for)?|show me|list|look up)\s+(?:the\s+)?(?:go\s+)?(?:libraries|library|packages?|modules?|a (?:library|package))\s*(?:for |to |about |that )?(.*)$/i);
  if (lookup && !/^(?:connected|related|imported|used)\b/i.test(lookup[1])) return { mode: 'find', query: lookup[1], lib: undefined };
  const docs = text.match(/^(?:(?:search|find|show|look up)(?: me)? (?:the )?)?(?:docs?|documentation|api reference)(?: for| on| about)?\s+(.+)$/i);
  if (docs) return { mode: 'docs', query: docs[1], lib: focus };
  if (lib && !/\b(?:between|and)\b/i.test(text) && /^(?:show|list|view|what|which|explore)\b.*\b(?:neighbors?|connected|connections?|dependencies|imports?)\b/i.test(text)) {
    return { mode: 'connections', query: text.match(/goported\.com\/[\w./-]+/)?.[0] ?? '', lib };
  }
  return null;
}
