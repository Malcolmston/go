import type { Lib } from './data';
import { GO_GIT } from './services';

// Use the Go proxy's canonical version format, including pseudo-versions.
// Check at both boundaries before a tag can be part of a copyable command.
export function moduleVersion(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 128) return null;
  const match = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*))?(?:\+incompatible)?$/.exec(value);
  return match && !match[4]?.split('.').some(part => /^0\d+$/.test(part)) ? value : null;
}

export function installCommand(lib: Lib, version: string) {
  return (lib.tool ? 'go install ' : 'go get ') + lib.pkg + '@' + version;
}

export function cloneCommand(lib: Lib) {
  return 'git clone ' + GO_GIT + '/' + lib.id + '.git';
}
