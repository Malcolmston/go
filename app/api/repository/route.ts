import { observeRoute } from '../../../src/operationalTelemetry';
import { GO_PROXY } from '../../../src/services';

export const dynamic = 'force-dynamic';

// The proxy publishes one slug per repository. Never accept a URL or pathname.
const slug = /^[a-z0-9][a-z0-9_-]{0,62}$/;
const version = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*))?(?:\+incompatible)?$/;

function validVersion(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 128) return false;
  const parts = version.exec(value);
  return !!parts && !parts[4]?.split('.').some(id => /^0\d+$/.test(id));
}

// Go proxy lists are unordered. Compare numeric fields without losing precision
// and put stable releases above prereleases with the same major/minor/patch.
function newestFirst(a: string, b: string) {
  const x = version.exec(a)!;
  const y = version.exec(b)!;
  for (let i = 1; i <= 3; i++) {
    if (x[i] !== y[i]) return BigInt(x[i]) > BigInt(y[i]) ? -1 : 1;
  }
  if (!x[4] || !y[4]) return Number(!!x[4]) - Number(!!y[4]);
  const left = x[4].split('.');
  const right = y[4].split('.');
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const l = left[i], r = right[i];
    if (l === r) continue;
    const ln = /^\d+$/.test(l), rn = /^\d+$/.test(r);
    if (ln && rn) return BigInt(l) > BigInt(r) ? -1 : 1;
    if (ln !== rn) return ln ? 1 : -1;
    return l > r ? -1 : 1;
  }
  return right.length - left.length;
}

function reply(body: object, status = 200) {
  const cache = status === 200 ? 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' : 'no-store';
  return Response.json(body, { status, headers: { 'Cache-Control': cache } });
}

async function readProxy(path: string) {
  const response = await fetch(GO_PROXY + path, {
    signal: AbortSignal.timeout(5000), redirect: 'error', next: { revalidate: 300 },
  });
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok || Number(response.headers.get('content-length')) > 1024 * 1024) {
    throw new Error('Invalid repository response');
  }
  const text = await response.text();
  if (text.length > 1024 * 1024) throw new Error('Repository response too large');
  return text;
}

async function handleGET(request: Request) {
  const names = new URL(request.url).searchParams.getAll('module');
  if (names.length > 1 || (names.length && !slug.test(names[0]))) return reply({ error: 'invalid_module' }, 400);
  try {
    if (!names.length) {
      const data = JSON.parse(await readProxy('/v1/modules') ?? 'null');
      if (!Array.isArray(data?.modules)) throw new Error('Missing modules');
      const modules = new Set<string>();
      for (const item of data.modules) {
        if (typeof item?.path !== 'string' || !item.path.startsWith('goported.com/')) continue;
        const id = item.path.slice('goported.com/'.length);
        if (slug.test(id)) modules.add(id);
      }
      return reply({ modules: [...modules].sort() });
    }

    const prefix = '/goported.com/' + names[0];
    const [list, info] = await Promise.all([readProxy(prefix + '/@v/list'), readProxy(prefix + '/@latest')]);
    if (list === null && info === null) return reply({ error: 'module_not_found' }, 404);
    const latest: unknown = info === null ? null : JSON.parse(info)?.Version;
    if (info !== null && !validVersion(latest)) throw new Error('Invalid latest version');
    const versions = new Set((list ?? '').split(/\s+/).filter(validVersion));
    // @latest can return a pseudo-version omitted from the tagged version list.
    if (typeof latest === 'string') versions.add(latest);
    return reply({ versions: [...versions].sort(newestFirst), latest });
  } catch {
    return reply({ error: 'repository_unavailable' }, 502);
  }
}

export const GET = observeRoute('/api/repository', 'GET', handleGET);
