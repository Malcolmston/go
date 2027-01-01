import type { ExampleDoc } from '../api/_lib/data';

export interface PlaygroundRequest {
  library: string;
  variant: 'project' | 'quick';
  files: Record<string, string>;
}

const MAX_FILE_BYTES = 80 * 1024;
const MAX_PROJECT_BYTES = 128 * 1024;
const utf8 = new TextEncoder();

// Only accept JSON records with their own data properties. In particular,
// inherited values and accessors cannot supply source files or options.
function isRecord(input: unknown): input is Record<string, unknown> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Reflect.ownKeys(input).every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    return typeof key === 'string' && descriptor?.enumerable && 'value' in descriptor;
  });
}

// Shared with the editor to identify editable source and embedded text assets.
// Passing this check alone never authorizes a client-supplied path.
export function isPlaygroundFile(name: string): boolean {
  return typeof name === 'string'
    && /\.(?:go|html|mustache|sql|txt|snap|json|tmpl|css|csv)$/.test(name)
    && !/_test\.go$/i.test(name)
    && name.split('/').every(part =>
      /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(part)
      && !part.includes('..')
      && !/^(?:readme|env|go\.(?:mod|sum|work))(?:\.|$)/i.test(part)
      && !['__proto__', 'prototype', 'constructor'].includes(part),
    );
}

export function parsePlaygroundRequest(input: unknown, example: ExampleDoc | null): PlaygroundRequest | null {
  if (!example || !isRecord(input) || Object.keys(input).some(key => !['library', 'variant', 'files'].includes(key))) {
    return null;
  }
  if (!Object.hasOwn(input, 'library') || !Object.hasOwn(input, 'files')) return null;
  const { library, files } = input;
  if (typeof library !== 'string' || library !== example.library || !/^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9_-]+)*$/.test(library)) {
    return null;
  }
  const variant = Object.hasOwn(input, 'variant') ? input.variant : 'project';
  if (variant !== 'project' && variant !== 'quick') return null;
  if (!isRecord(files) || !Object.hasOwn(files, 'main.go')) return null;
  const main = files['main.go'];
  if (typeof main !== 'string' || main.length > MAX_FILE_BYTES || !main.trim()) return null;

  // Resolve every output name from the trusted project, never from the client.
  // Only plain text entries can cross this boundary, never links or file modes.
  const sources = new Map([['main.go', main]]);
  if (variant === 'project') {
    for (const file of example.files ?? []) {
      if (!isPlaygroundFile(file.name)) continue;
      if (sources.has(file.name) || Object.keys(file).some(k => k !== 'name' && k !== 'content')) return null;
      sources.set(file.name, file.content);
    }
  }
  if (Object.keys(files).some(name => !sources.has(name))) return null;

  let total = 0;
  for (const [name, original] of sources) {
    const text = Object.hasOwn(files, name) ? files[name] : original;
    if (typeof text !== 'string' || text.length > MAX_FILE_BYTES || text.includes('\0')) return null;
    const bytes = utf8.encode(text).byteLength;
    total += bytes;
    if (bytes > MAX_FILE_BYTES || total > MAX_PROJECT_BYTES) return null;
    sources.set(name, text);
  }
  return { library, variant, files: Object.fromEntries(sources) };
}
