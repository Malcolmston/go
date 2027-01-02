// Resolve short follow-ups against the user's actual selection. Generated prose
// often names related libraries and must not silently switch the conversation.
import { LIBS, type Lib } from './data';
import { namedLibrary, slug, type AskMode } from './askIndex';
import type { ConnectionView } from './askConnections';

export type GraphOptions = { view?: ConnectionView; format?: 'table' | 'graph' };
type Subject = GraphOptions & { lib: Lib; path: string; target?: string };
type Turn = {
  role: string; question?: string; library?: Lib; query?: string; mode?: AskMode;
  graphOptions?: GraphOptions;
  parts?: readonly { type: string; text?: unknown; state?: string; output?: unknown }[];
};
type Request = { mode: AskMode; query: string; lib?: Lib; graphOptions?: GraphOptions };

const byId = new Map(LIBS.map(lib => [lib.id, lib]));
const pathPattern = /\bgoported\.com\/[a-z0-9._-]+(?:\/[\w.-]+)*/gi;
function subjectForPath(value: unknown): Subject | undefined {
  if (typeof value !== 'string' || value.length > 200) return;
  const path = value.replace(/[.,]+$/, '').replace(/^goported\.com\/socket\.io(?=\/|$)/i, 'goported.com/socketio');
  const lib = byId.get(slug(path.split('/')[1]?.toLowerCase() ?? ''));
  if (!lib || !/^goported\.com\/[\w.-]+(?:\/[\w-][\w.-]*)*$/i.test(path)) return;
  return { lib, path };
}

const subjectOf = (lib: Lib): Subject => ({ lib, path: lib.pkg });
function namedSubject(text: string): Subject | undefined {
  const [from, to] = text.match(pathPattern) ?? [];
  if (from) {
    const source = subjectForPath(from);
    if (!source) return;
    return { ...source, target: subjectForPath(to)?.path };
  }
  const lib = namedLibrary(text);
  if (lib) return subjectOf(lib);
}

// Pairs in ordinary prose are interpreted as a path only when both endpoints
// are explicit, so a vague request after comparing three libraries stays open.
function pairIn(text: string): Subject | undefined {
  const pair = text.match(/(?:^|\b(?:between|from|connect|graph|path)\s+)([^,?\n]+?)\s+(?:and|to|with|->|→)\s+([^,?\n]+)$/i);
  if (!pair) return;
  const a = namedSubject(pair[1]);
  const b = namedSubject(pair[2]);
  if (a && b && a.path !== b.path) return { ...a, target: b.path };
}

function toolSubject(parts: Turn['parts']): Subject | undefined {
  const candidates = new Map<string, Subject>();
  for (const part of parts ?? []) {
    if (part.state !== 'output-available' ||
        !/^tool-(getConnections|getRepository|getExample|getParity|searchSymbols|findLibraries)$/.test(part.type)) continue;
    for (const result of Array.isArray(part.output) ? part.output : [part.output]) {
      if (!result || typeof result !== 'object' || result.found === false || typeof result.library !== 'string') continue;
      const lib = byId.get(slug(result.library));
      if (!lib) continue;
      const path = subjectForPath(result.package);
      const item = path?.lib === lib ? path : subjectOf(lib);
      if (part.type === 'tool-getConnections' && result.found === true)
        return { ...item, target: subjectForPath(result.target?.package)?.path };
      const previous = candidates.get(lib.id);
      candidates.set(lib.id, previous && previous.path !== item.path ? subjectOf(lib) : item);
    }
  }
  if (candidates.size === 1) return candidates.values().next().value;
}

export function relationship(text: string): ConnectionView | undefined {
  if (/\b(?:imported by|importers?|dependents?|reverse (?:imports?|dependencies)|(?:who|what|which)(?: [\w-]+){0,3} (?:imports|uses|depends? on|depend on)\b)/i.test(text) &&
      !/\b(?:do|does|dose|dos)\b/i.test(text)) return 'importers';
  if (/\b(?:related|ownership|shared (?:owner|upstream)|siblings?)\b/i.test(text)) return 'related';
  if (/\b(?:dependencies|dependency|imports?|depends? on|uses?|deps)\b/i.test(text)) return 'imports';
  if (/\b(?:all (?:connections|relationships)|neighbors?)\b/i.test(text)) return 'all';
}

export function conversationSubject(timeline: readonly Turn[]): Subject | undefined {
  let tool: Subject | undefined;
  for (const item of timeline.slice(-12).reverse()) {
    if (item.role === 'assistant') {
      tool = toolSubject(item.parts);
      continue;
    }
    if (item.role === 'lookup') {
      if (item.mode === 'chart') return;
      const [a, b] = (item.query || '').split(/\s*(?:->|→|\s+to\s+)\s*/, 2);
      const source = (item.mode === 'connections' && namedSubject(a)) ||
        (item.library ? subjectOf(item.library) : namedSubject(item.query || ''));
      if (source) return { ...source, target: item.mode === 'connections' && b ? namedSubject(b)?.path : undefined,
        ...item.graphOptions };
      return;
    }
    if (item.role !== 'user') continue;
    const text = item.parts?.flatMap(p => p.type === 'text' && typeof p.text === 'string' ? [p.text] : []).join(' ') || '';
    const question = text.replace(/^I'm using [^\n]+\.\n\n/, '');
    const source = pairIn(question) ?? namedSubject(question) ?? tool ?? namedSubject(text);
    if (source) return { ...source, view: relationship(question) };
    if (!/\b(?:it|that|this|those|them|more|again|same|these|its)\b/i.test(question)) return;
    tool = undefined;
  }
  return tool;
}

const intro = /^(?:please )?(?:(?:can|could|would) you )?(?:(?:show|so|sho|shwo|draw|make|display|give|generate|list|view|visuali[sz]e|plot)(?: me)? )?(?:(?:it|this|that|them|these|those) (?:as|in|on) )?(?:(?:a|an|the|its|their) )?/i;
const graphOnly = /^(?:(?:dependency|package|import|connection|relationship) )?(?:graph|diagram|map|network)(?: (?:of |for )?(?:it|that|this|these|them|those|please|again|instead))?$/i;
const depsQuestion = /^(?:what|which) (?:goported |go )?(?:librar(?:ies|ys|y)|packages?|modules?|dependencies|imports?) (?:does|dose|dos|do) (.+?) (?:use|import|depend on|require|need|have)$/i;
const reverseQuestion = /^(?:who|what|which)(?: (?:libraries|packages?|modules?))? (?:imports?|uses?|depends? on) (.+)$/i;
const graphPhrase = /\b(?:graph|diagram|visuali[zs]e|map|connections?|imports?|importers?|dependencies|dependents?|related packages|dependency tree)\b/i;
export function followUp(question: string, previous?: Subject, focus?: Lib): Request | undefined {
  if (/\n/.test(question) || question.length > 320) return;
  const text = question.trim().replace(/[?!.]+$/, '').replace(/\s+/g, ' ');
  const simple = text.replace(intro, '');
  const command = /^\/(?:graph|connections)$/i.test(text);
  const direct = text.match(depsQuestion) || text.match(/^(?:what|which) (?:do|does|dose|dos) (.+?) (?:import|depend on|require|use)$/i);
  const reverse = direct ? null : text.match(reverseQuestion);
  const picked = focus && focus.id !== previous?.lib.id ? subjectOf(focus) : previous ?? (focus && subjectOf(focus));
  if (/^(?:(?:its|their|the) )?(?:git )?(?:repo|repository|examples?|quick start|sample code|code example|docs|api reference)$/i.test(simple) && picked) {
    const mode = /repo/i.test(simple) ? 'repository' : /docs|api/i.test(simple) ? 'docs' : 'examples';
    return { mode, query: mode === 'docs' ? picked.path : '', lib: picked.lib };
  }
  const another = text.match(/^(?:what about|how about|same for|do the same for|now for) (.+)$/i);
  if (another && previous?.format && !previous.target) {
    const next = namedSubject(another[1]);
    if (next && [next.lib.id, next.lib.name.toLowerCase(), next.path.toLowerCase()].includes(another[1].toLowerCase()))
      return { mode: 'connections', query: next.path, lib: next.lib,
        graphOptions: { view: previous.view, format: previous.format } };
  }
  const table = /^(?:table|list)(?: (?:of )?(?:these|them|those|imports|dependencies|importers|instead))?$/i.test(simple);
  const bareGraph = graphOnly.test(simple) || command || /^(?:graph|diagram|visuali[sz]e|map) (?:it|this|that|them|these|those)$/i.test(text);
  const onlyRelation = /^(?:direct imports?|importers?|imports?|dependencies|deps|dependents?|related packages|shared (?:owner|upstream)|reverse (?:dependencies|imports)|all (?:connections|relationships)|who uses it|who imports it)$/i.test(simple);
  if (!direct && !reverse && !bareGraph && !onlyRelation && !table &&
      (!graphPhrase.test(text) || !/^(?:show|so|draw|make|graph|visuali[sz]e|map|diagram|display|connections|list|give|plot|view|what|which|explore|dependency|package graph|imports|dependencies|can you show|please show)\b/i.test(text))) return;
  if (/\b(?:explain|implement|write|debug|why|compare|versus|code for|without|by ecosystem|by (?:api )?symbols?|chart|standard library|stdlib|node\.js|npm|transitive|indirect)\b/i.test(text)) return;
  if (/^graph (?:of )?(?:the )?(?:libraries|packages|symbols|api symbols)(?: by .*)?$/i.test(simple)) return;
  const pair = pairIn(text);
  if (/\b(?:and|between|versus|vs)\b/i.test(text) && !pair) return;
  const explicit = pair ?? namedSubject(text);
  const subject = explicit ?? picked;
  // An unknown name is not an instruction to reuse the previous library.
  const relative = /^(?:it|this|that|this package|this library|that package|that library|them)$/i.test(direct?.[1] || reverse?.[1] || '');
  if (!explicit && !relative && !bareGraph && !onlyRelation && !table) return;
  if (table && (!subject || subject.target || subject.view === 'related' || subject.view === 'all')) return;
  if (!subject) return { mode: 'connections', query: '' };
  const view = reverse ? 'importers' : direct ? 'imports' : relationship(text) ?? subject.view;
  const target = pair?.target ?? (bareGraph && !explicit ? subject.target : undefined);
  const format = !target && (table || !!direct || !!reverse || /^list\b/i.test(text)) ? 'table' : 'graph';
  return { mode: 'connections', query: subject.path + (target ? ' -> ' + target : ''), lib: subject.lib,
    graphOptions: { view, format } };
}

// A model can return prose or an Explore link despite being asked for a visual.
// Recover just the graph in compound requests, leaving the explanation intact.
export function requestedGraph(question: string, previous?: Subject) {
  if (!/\b(?:graph|diagram|visuali[zs]e)\b/i.test(question) ||
      /\b(?:no|without|skip|avoid|don't|never|graph theory|graph database|write|code|implement|create a function|chart|symbols|by ecosystem)\b/i.test(question)) return;
  const text = question.replace(/^I'm using [^\n]+\.\n\n/, '').replace(/^Previous package lookup: [^\n]+\n\n/, '');
  if (!/^(?:(?:please|can you|could you) )?(?:graph|show|so|draw|give|display|visuali[sz]e|make|diagram)\b/i.test(text)) return;
  const chosen = pairIn(text) ?? namedSubject(text) ?? previous;
  if (chosen && (chosen.target || /\b(?:packages?|connections?|imports?|dependencies|dependency|graph|diagram)\b/i.test(text))) return chosen;
}
