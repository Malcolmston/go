import { GO_GIT } from '../../../src/services';
import modules from '../module-discovery/modules.json';
import { observeRoute } from '../../../src/operationalTelemetry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Keep the public HTTP surface and its binding types strictly read-only.
const publicRepos = new Set(Object.keys(modules));
const maxPreview = 256 * 1024;
const pageSize = 25;
const activityLimit = 100;
type Ref = { name: string; kind: string; shortName: string; hash: string; peeledHash?: string };
type Entry = { name: string; mode: string; type: string; size?: number };
type Commit = { hash: string; message: string; authoredAt: number; author: { name: string } };
type Refs = { head: { target: string; hash: string | null }; refs: Ref[]; cursor?: string };
type Repository = {
  listRefs(args: { limit: number; cursor?: string; prefix?: string }): Promise<Refs>;
  readTree(args: { ref: string; path: string; limit: number; cursor?: string }): Promise<{ entries: Entry[]; cursor?: string } | null>;
  readFile(args: { ref: string; path: string }): Promise<Blob | null>;
  log(args: { ref: string; offset: number; limit: number }): Promise<Commit[]>;
  [Symbol.dispose]?(): void;
};

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: {
    'Cache-Control': status === 200 ? 'public, max-age=30, s-maxage=60' : 'no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}

function validRef(value: string) {
  return value.length <= 200 && /^[A-Za-z0-9][A-Za-z0-9._/@+-]*$/.test(value) &&
    !value.includes('..') && !value.includes('//');
}

function validPath(path: string) {
  return path.length <= 500 && (!path || path.split('/').every(part =>
    part && part !== '.' && part !== '..' && !part.includes('\\') &&
    [...part].every(ch => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127)));
}

function publicRef(entry: Ref) {
  const { name, shortName, kind, hash, peeledHash } = entry;
  return { name, shortName, kind, hash: peeledHash || hash };
}

async function resolveRef(repo: Repository, page: Refs, request: string) {
  const ref = request === 'HEAD' ? page.head?.target || 'HEAD' : request;
  if (!validRef(ref)) return null;
  if (ref === page.head?.target && page.head.hash) return { ref, hash: page.head.hash };
  // Artifacts accepts short names and commit IDs. Resolve a full ref to its
  // exact object to distinguish same-named branches and annotated tags.
  if (ref === page.head.hash || page.refs.some(row => (row.peeledHash || row.hash) === ref)) {
    return { ref, hash: ref };
  }
  if (!ref.startsWith('refs/')) {
    // Verify unlisted commit IDs and disambiguate short names. Pin every read
    // to the same revision, even if the branch moves during this request.
    const [commit] = await repo.log({ ref, offset: 0, limit: 1 });
    return commit ? { ref, hash: commit.hash } : null;
  }
  const entry = page.refs.find(row => row.name === ref) ??
    (await repo.listRefs({ prefix: ref, limit: 10 })).refs.find(row => row.name === ref);
  return entry ? { ref, hash: entry.peeledHash || entry.hash } : null;
}

function sizeOf(entry: Entry) {
  const size = entry.size;
  return typeof size === 'number' && Number.isSafeInteger(size) && size >= 0 ? size : undefined;
}

function regularFile(entry: Entry) {
  return entry.mode === '100644' || entry.mode === '100755';
}

async function preview(repo: Repository, ref: string, path: string) {
  const split = path.lastIndexOf('/');
  const parent = path.slice(0, Math.max(split, 0)), file = path.slice(split + 1);
  // Check metadata before buffering any bytes. Bound the number of lookups
  // even for large directories and never follow a symlink or a gitlink.
  let cursor: string | undefined;
  for (let i = 0; i < 4; i++) {
    const tree = await repo.readTree({ ref, path: parent, limit: 1000, cursor });
    const entry = tree?.entries.find(row => row.name === file);
    if (!entry) {
      if (!tree?.cursor) break;
      cursor = tree.cursor;
      continue;
    }
    if (!regularFile(entry)) break;
    const size = sizeOf(entry);
    if (size === undefined || size > maxPreview) return { size, text: null };
    const blob = await repo.readFile({ ref, path });
    if (!blob) break;
    if (blob.size > maxPreview) return { size: blob.size, text: null };
    const bytes = await blob.arrayBuffer();
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return { size, text: text.includes('\0') ? null : text };
    } catch {
      return { size, text: null };
    }
  }
  return null;
}

function label(value: string) {
  return value.slice(0, 320).split(/[\r\n]/, 1)[0].replace(/\S+@\S+/g, '[redacted]');
}

function commitSummary(row: Commit) {
  const date = new Date(row.authoredAt * 1000);
  return { hash: row.hash, message: label(row.message), author: label(row.author?.name || ''),
    date: Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '' };
}

// The binding walks the first-parent chain newest first. Limit activity to one
// log page and one directory lookup. Never return commit bodies or emails.
async function recentActivity(repo: Repository, ref: string) {
  const rows = await repo.log({ ref, offset: 0, limit: activityLimit });
  const sample = rows.slice(0, activityLimit).map(commitSummary);
  const authors = new Map<string, number>();
  const dates = new Map<string, number>();
  for (const { author, date } of sample) {
    const name = author.trim() || 'Unknown';
    authors.set(name, (authors.get(name) ?? 0) + 1);
    if (date) dates.set(date, (dates.get(date) ?? 0) + 1);
  }

  // A regular file confirms that a definition exists, never a run outcome.
  const ci = await repo.readTree({ ref, path: '.goported', limit: 1000 });
  const configured = ci?.entries.some(entry => entry.name === 'ci.yml' && regularFile(entry));
  return {
    sampleSize: sample.length,
    uniqueAuthors: authors.size,
    authors: Array.from(authors, ([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    dates: Array.from(dates, ([date, count]) => ({ date, count }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    latest: sample[0] ?? null,
    ciPath: configured ? '.goported/ci.yml' : null,
  };
}

const ciLabels = new Map([
  ['queued', 'Queued'], ['validating', 'Validating'], ['failed', 'Validation failed'],
  ['verified', 'Verified'], ['pending', 'Awaiting approval'], ['approved', 'Approved'],
  ['publishing', 'Publishing'], ['published', 'Published'], ['publish_failed', 'Publication failed'],
]);

type PortCI = { fetch(request: Request): Promise<Response> };
type PublicRun = { id?: string; traced?: boolean; error?: string; repo: string; sha: string; version: string; label: string; dry: boolean; updated: number };
let feed: { expires: number; rows: PublicRun[] } | undefined;

// A same-zone HTTP subrequest can miss the /ci/* route on the Git host.
// The binding requests only the public feed, with no incoming user headers.
// Cache sanitized data, never a request, response or cross-request promise.
async function publicRuns(service?: PortCI) {
  if (service && feed && feed.expires > Date.now()) return feed.rows;
  const url = GO_GIT + '/ci/runs';
  const init = { redirect: 'error' as const, signal: AbortSignal.timeout(2500) };
  const response = service ? await service.fetch(new Request(url, init)) :
    await fetch(url, { ...init, next: { revalidate: 60 } });
  if (!response.ok || Number(response.headers.get('Content-Length')) > 512 * 1024) return;
  const body = await response.text();
  if (body.length > 512 * 1024) return;
  const { runs } = JSON.parse(body);
  if (!Array.isArray(runs)) return;
  const rows: PublicRun[] = [];
  for (const row of runs.slice(0, 150)) {
    const label = ciLabels.get(row?.state);
    if (!label || !publicRepos.has(row.repo) || typeof row.version !== 'string' ||
        !/^v[0-9][0-9A-Za-z.+-]{0,126}$/.test(row.version) ||
        typeof row.sha !== 'string' || !/^[a-f0-9]{40}$/.test(row.sha) ||
        (row.dry !== 0 && row.dry !== 1) || !Number.isFinite(row.updated) ||
        !Number.isFinite(new Date(row.updated).getTime())) continue;
    const result: PublicRun = { repo: row.repo, sha: row.sha, version: row.version, label, dry: row.dry === 1, updated: row.updated };
    if (row.traced === 1 && typeof row.id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(row.id)) {
      result.id = row.id;
      result.traced = true;
    }
    if (label.endsWith('failed') && typeof row.error === 'string') result.error = row.error.slice(0, 160);
    rows.push(result);
  }
  rows.sort((a, b) => b.updated - a.updated);
  if (service) feed = { expires: Date.now() + 60000, rows };
  return rows;
}

async function portRuns(name: string, hash: string, service?: PortCI) {
  try {
    const rows = await publicRuns(service);
    if (!rows) return;
    const runs = rows.filter(row => row.repo === name).map(({ sha, version, label, dry, updated, id, traced, error }) =>
      ({ sha, version, label, dry, updated, id, traced, error }));
    const match = runs.find(row => row.sha === hash) ?? runs[0];
    const run = match && { sha: match.sha, version: match.version, label: match.label, dry: match.dry };
    return { runs, run };
  } catch { /* Source and contribution history remain available if PortCI is offline. */ }
}

async function handleGET(request: Request) {
  const params = new URL(request.url).searchParams;
  const name = params.get('repo') || '';
  if (!publicRepos.has(name)) return json({ error: 'Repository not found' }, 404);
  const view = params.get('view') || 'tree', path = params.get('path') || '';
  const requested = params.get('ref') || 'HEAD', cursor = params.get('cursor') || undefined;
  const offset = params.get('offset') || '0';
  if (!['tree', 'file', 'commits', 'refs', 'activity'].includes(view) || !validPath(path) || !validRef(requested) ||
      (view === 'file' && !path) || (cursor && cursor.length > 2048) || !/^\d{1,4}$/.test(offset)) {
    return json({ error: 'Invalid repository location' }, 400);
  }

  let repo: Repository | undefined;
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare');
    const { env } = getCloudflareContext();
    const binding = (env as { HOSTED_GIT?: { get(name: string): Promise<Repository> } }).HOSTED_GIT;
    if (!binding) return json({ error: 'Git is temporarily unavailable' }, 503);
    repo = await binding.get(name);
    const page = await repo.listRefs({ limit: 100, cursor: view === 'refs' ? cursor : undefined });
    const selected = await resolveRef(repo, page, requested);
    if (!selected) return json({ error: 'Reference not found' }, 404);
    const base = { ref: selected.ref, hash: selected.hash, refs: page.refs.filter(item => validRef(item.name)).map(publicRef) };
    const ref = selected.hash;

    if (view === 'refs') return json({ ...base, cursor: page.cursor, hasMore: Boolean(page.cursor) });
    if (view === 'activity') {
      const service = (env as { PORTCI?: PortCI }).PORTCI;
      const [activity, ci] = await Promise.all([recentActivity(repo, ref), portRuns(name, ref, service)]);
      return json({ ...base, activity, ...ci });
    }
    if (view === 'commits') {
      const rows = await repo.log({ ref, offset: Number(offset), limit: pageSize + 1 });
      const commits = rows.slice(0, pageSize).map(commitSummary);
      return json({ ...base, commits, hasMore: rows.length > pageSize && Number(offset) < 9975 });
    }
    if (view === 'file') {
      const file = await preview(repo, ref, path);
      return file ? json({ ...base, ...file }) : json({ error: 'File not found' }, 404);
    }

    const tree = await repo.readTree({ ref, path, limit: 200, cursor });
    if (!tree) return json({ error: 'Directory not found' }, 404);
    const entries = tree.entries.map(row => ({
      name: row.name,
      type: row.type === 'tree' || row.mode === '40000' ? 'tree' : regularFile(row) ? 'file' : 'other',
      size: sizeOf(row),
    })).sort((a, b) => Number(b.type === 'tree') - Number(a.type === 'tree') || a.name.localeCompare(b.name));
    return json({ ...base, entries, cursor: tree.cursor, hasMore: Boolean(tree.cursor) });
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === 'NOT_FOUND') return json({ error: 'Repository not found' }, 404);
    if (code === 'INVALID_INPUT') return json({ error: 'Invalid repository location' }, 400);
    if (code === 'RATE_LIMITED' || code === 'OPS_LIMIT_EXCEEDED') return json({ error: 'Try again later' }, 429);
    return json({ error: 'Git is temporarily unavailable' }, 503);
  } finally {
    try { repo?.[Symbol.dispose]?.(); } catch { /* The request may already have ended. */ }
  }
}

export const GET = observeRoute('/api/git', 'GET', handleGET);
