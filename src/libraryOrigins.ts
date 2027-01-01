import type { Lib } from './data';

// The reference snippets sometimes show a client written in a different language.
const overrides: Record<string, string> = {
  matplotlib: 'Python', pandas: 'Python', numpy: 'Python', sqlite: 'C', gltf: 'Khronos',
};

export function ecosystemOf(lib: Pick<Lib, 'id' | 'source'>) {
  return overrides[lib.id] ?? lib.source ?? 'Node.js';
}

// Keep this order stable when search results change.
export const originColors: Record<string, string> = {
  'Node.js': '#55b76c', Python: '#398ce1', C: '#737dec', Elixir: '#ae7ad6',
  Go: '#00aecb', Java: '#f36d3c', Khronos: '#dc4d6f', Ruby: '#e34548', Rust: '#c9844d',
  Collection: '#269ead',
};

export function groupByOrigin<T>(items: readonly T[], getOrigin: (item: T) => string): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const name = getOrigin(item);
    const group = groups.get(name);
    if (group) group.push(item);
    else groups.set(name, [item]);
  }
  const order = Object.keys(originColors);
  const rank = (name: string) => Object.hasOwn(originColors, name) ? order.indexOf(name) : order.length;
  return Array.from(groups).sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'en'));
}

// The symbol describes what the library does. The tint identifies its origin.
const symbols: Record<string, string> = {
  express: 'route', passport: 'passport', socketio: 'bolt', chalk: 'palette', morgan: 'scroll',
  fastmcp: 'plug', streamlit: 'sliders', algebra: 'square-root-variable', opencv: 'eye',
  oban: 'list-check', gltf: 'cube', sled: 'database', migrate: 'arrows-turn-right',
  lucene: 'magnifying-glass', quartz: 'clock', sqlite: 'database', redis: 'layer-group',
  prisma: 'diagram-project', pandas: 'table', numpy: 'table-cells', matplotlib: 'chart-line',
  pdfkit: 'file-pdf', sharp: 'wand-magic-sparkles', puppeteer: 'masks-theater', liveview: 'bolt',
  cheerio: 'sitemap', handlebars: 'window-maximize', axios: 'right-left', lodash: 'toolbox',
  moment: 'clock', jest: 'vial-circle-check', jwt: 'key', nodemailer: 'envelope', yaml: 'file-code',
  jose: 'lock', rrule: 'calendar-day', jq: 'filter', sequelize: 'database', d3: 'chart-column',
  reactcli: 'terminal', zod: 'circle-check', jsonpatch: 'code-compare', commander: 'terminal',
  xmlparser: 'file-code', decimal: 'calculator', exceljs: 'file-excel', networkx: 'diagram-project',
  graphql: 'circle-nodes', docx: 'file-word', scipy: 'flask', sklearn: 'chart-simple',
  turf: 'map-location-dot', jsonata: 'filter', toml: 'gear', uuid: 'fingerprint', nanoid: 'hashtag',
  lrucache: 'memory', eventemitter3: 'tower-broadcast', mitt: 'bullhorn', prettybytes: 'hard-drive',
  'humanize-duration': 'stopwatch', filesize: 'weight-hanging', dotenv: 'sliders', ini: 'gear',
  papaparse: 'file-csv', bigjs: 'arrow-up-9-1', fractionjs: 'divide', bignumber: 'calculator',
  json5: 'file-lines', jsonc: 'comment-dots', querystring: 'link', he: 'code',
  camelcase: 'font', decamelize: 'text-height', diff: 'code-compare', 'simple-statistics': 'chart-pie',
  mathjs: 'square-root-variable', chroma: 'swatchbook', color: 'palette', validator: 'list-check',
  ajv: 'clipboard-check', joi: 'circle-check', yup: 'check-double', superstruct: 'cubes',
  quicklru: 'gauge-high', minimatch: 'asterisk', plimit: 'hourglass-half', micromatch: 'magnifying-glass',
  glob: 'folder-tree', luxon: 'globe', datefns: 'calendar-days', dayjs: 'sun', cronparser: 'clock',
  icaljs: 'calendar-check', mustache: 'window-restore', ejs: 'file-code', fflate: 'compress',
  pako: 'minimize', nunjucks: 'object-group', liquidjs: 'droplet', turndown: 'file-arrow-down',
  csstree: 'sitemap', jszip: 'file-zipper', tar: 'box-archive',
};

export function libraryIcon(id: string) {
  if (id === 'react' || id === 'markdown') return 'fa-brands fa-' + id;
  return 'fa-solid fa-' + (symbols[id] ?? 'cube');
}
