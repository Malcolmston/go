import type { Language } from '../../src/components/AceCode';

// Keep detection separate from the viewer. Paths select a known mode, never
// a module name to import from the network.
const names = new Map<string, Language>([
  ['go.mod', 'golang'], ['go.sum', 'golang'], ['go.work', 'golang'], ['go.work.sum', 'golang'],
  ['.gitconfig', 'ini'], ['.gitmodules', 'ini'], ['.editorconfig', 'ini'], ['.npmrc', 'ini'],
  ['.gitignore', 'gitignore'], ['.gitattributes', 'gitignore'], ['.dockerignore', 'gitignore'],
  ['.npmignore', 'gitignore'], ['.prettierignore', 'gitignore'],
  ['.prettierrc', 'json5'], ['.eslintrc', 'json5'], ['.babelrc', 'json5'],
  ['.bashrc', 'sh'], ['.zshrc', 'sh'], ['.profile', 'sh'],
  ['gemfile', 'ruby'], ['rakefile', 'ruby'], ['cargo.lock', 'toml'],
  ['readme', 'markdown'], ['changelog', 'markdown'], ['contributing', 'markdown'],
]);

const extensions = new Map<string, Language>([
  ['go', 'golang'], ['mod', 'golang'], ['proto', 'protobuf'],
  ['md', 'markdown'], ['mdx', 'markdown'], ['markdown', 'markdown'], ['mdown', 'markdown'],
  ['sh', 'sh'], ['bash', 'sh'], ['zsh', 'sh'], ['ksh', 'sh'], ['ps1', 'powershell'],
  ['cmd', 'batchfile'], ['bat', 'batchfile'], ['mk', 'makefile'], ['dockerfile', 'dockerfile'],
  ['yaml', 'yaml'], ['yml', 'yaml'], ['goported', 'yaml'], ['toml', 'toml'], ['ini', 'ini'], ['cfg', 'ini'],
  ['properties', 'properties'], ['json', 'json'], ['jsonl', 'json'], ['ndjson', 'json'],
  ['geojson', 'json'], ['jsonc', 'json5'], ['json5', 'json5'], ['webmanifest', 'json'],
  ['js', 'javascript'], ['cjs', 'javascript'], ['mjs', 'javascript'], ['jsx', 'jsx'],
  ['ts', 'typescript'], ['cts', 'typescript'], ['mts', 'typescript'], ['tsx', 'tsx'],
  ['css', 'css'], ['scss', 'scss'], ['less', 'less'], ['xml', 'xml'], ['svg', 'xml'],
  ['html', 'html'], ['htm', 'html'], ['xhtml', 'html'], ['tmpl', 'html'], ['gohtml', 'html'],
  ['hbs', 'handlebars'], ['mustache', 'handlebars'], ['sql', 'sql'],
  ['graphql', 'graphqlschema'], ['gql', 'graphqlschema'], ['diff', 'diff'], ['patch', 'diff'],
  ['py', 'python'], ['pyw', 'python'], ['pyi', 'python'], ['rb', 'ruby'], ['gemspec', 'ruby'],
  ['java', 'java'], ['kt', 'kotlin'], ['kts', 'kotlin'], ['scala', 'scala'], ['cs', 'csharp'],
  ['c', 'c_cpp'], ['cc', 'c_cpp'], ['cpp', 'c_cpp'], ['cxx', 'c_cpp'], ['h', 'c_cpp'],
  ['hh', 'c_cpp'], ['hpp', 'c_cpp'], ['hxx', 'c_cpp'], ['rs', 'rust'], ['swift', 'swift'],
  ['ex', 'elixir'], ['exs', 'elixir'], ['php', 'php'], ['lua', 'lua'], ['pl', 'perl'],
]);

export function gitLanguage(path: string): Language {
  const lower = path.toLowerCase();
  const name = lower.slice(lower.lastIndexOf('/') + 1);
  if (/(?:^|\/)\.git\/config$/.test(lower)) return 'ini';
  if (/^(?:dockerfile|containerfile)(?:\.|$)/.test(name)) return 'dockerfile';
  if (/^(?:gnu)?makefile(?:\.|$)/.test(name)) return 'makefile';
  if (/^\.env(?:\.|$)/.test(name)) return 'sh';
  const dot = name.lastIndexOf('.');
  return names.get(name) ?? (dot < 0 ? undefined : extensions.get(name.slice(dot + 1))) ?? 'text';
}
