import { getGraph } from '../../../api/_lib/data';
import { cloneCommand, installCommand, moduleVersion } from '../../../src/askVersion';
import { LIBS } from '../../../src/data';
import { ecosystemOf } from '../../../src/libraryOrigins';
import { gitPage, GO_PROXY, repositoryPage } from '../../../src/services';
import { librarySlug, repositoryId } from './catalog';

// @latest is small. Bound chunked responses too, and never let an offline
// registry hide repository links or counts from the embedded package index.
async function latestVersion(modulePath: string, signal?: AbortSignal) {
  const limit = 8192;
  try {
    const timeout = AbortSignal.timeout(2500);
    const response = await fetch(GO_PROXY + '/' + modulePath + '/@latest', {
      redirect: 'error', next: { revalidate: 300 },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > limit) {
      await response.body?.cancel();
      return null;
    }
    const reader = response.body.getReader();
    const bytes = new Uint8Array(limit);
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > limit) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    return moduleVersion(JSON.parse(new TextDecoder().decode(bytes.subarray(0, size)))?.Version);
  } catch {
    return null;
  }
}

export async function getRepository({ library }: { library: string }, signal?: AbortSignal) {
  const term = typeof library === 'string' ? library.trim().toLowerCase() : '';
  // Always derive the request path and command arguments from a published record.
  const key = librarySlug(term.replace(/^goported\.com\//, ''));
  const lib = LIBS.find(item => item.id === key) ?? LIBS.find(item => item.name.toLowerCase() === term);
  if (!lib) return { found: false as const };
  const entry = getGraph().libraries.find(item => item.id === repositoryId(lib.id));
  const latest = await latestVersion(lib.pkg, signal);
  return {
    found: true as const, library: lib.id, name: lib.name, module: lib.pkg,
    upstream: lib.node, origin: ecosystemOf(lib), description: lib.tagline,
    packageCount: entry?.packageCount ?? null, symbolCount: entry?.symbolCount ?? null,
    gitUrl: gitPage(lib.id), moduleUrl: repositoryPage(lib.id), url: '/lib/' + lib.id,
    clone: cloneCommand(lib), latest, install: latest ? installCommand(lib, latest) : null,
  };
}
