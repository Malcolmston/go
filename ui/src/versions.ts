// Version information is server-first. One summary request feeds every badge
// on the aggregate site; standalone static library sites still work through
// the direct public GitHub API if the route is absent or has no entry.
const OWNER = 'malcolmston';
const GH: RequestInit = { headers: { Accept: 'application/vnd.github+json' } };

export interface Version {
  tag: string;
  pre: boolean;
}

export interface Release {
  id: number;
  tag_name: string;
  published_at: string;
  html_url: string;
  body: string;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function safeHttpUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? value : '';
  } catch {
    return '';
  }
}

async function json(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`Version data unavailable (${res.status})`);
  return res.json();
}

type Summary = Record<string, unknown>;
let memo: { fetcher: typeof fetch; promise: Promise<Summary | null>; expiresAt: number } | undefined;

function versionSummary(): Promise<Summary | null> {
  // Share in-flight requests too. Refresh periodically, and avoid reusing the
  // cached response when the fetch implementation changes.
  if (memo && memo.fetcher === globalThis.fetch && Date.now() < memo.expiresAt) return memo.promise;
  const entry = {
    fetcher: globalThis.fetch,
    expiresAt: Date.now() + 60_000,
    promise: json('/api/versions').then((payload) => {
      if (!isObject(payload) || !isObject(payload.repos)) return null;
      return payload.repos;
    }).catch(() => null),
  };
  memo = entry;
  return entry.promise;
}

const repoPath = (repo: string): string =>
  `https://api.github.com/repos/${OWNER}/${encodeURIComponent(repo)}`;

export async function getVersion(repo: string): Promise<Version | null> {
  const summary = await versionSummary();
  const entry = summary && Object.hasOwn(summary, repo) ? summary[repo] : null;
  if (isObject(entry) && typeof entry.tag === 'string' && entry.tag !== '') {
    return { tag: entry.tag, pre: entry.prerelease === true };
  }
  try {
    const latest = await json(`${repoPath(repo)}/releases/latest`, GH);
    if (isObject(latest) && typeof latest.tag_name === 'string' && latest.tag_name !== '') {
      return { tag: latest.tag_name, pre: latest.prerelease === true };
    }
  } catch {
    // Some libraries publish tags without GitHub Releases.
  }
  try {
    const tags = await json(`${repoPath(repo)}/tags?per_page=1`, GH);
    if (Array.isArray(tags) && isObject(tags[0]) && typeof tags[0].name === 'string' && tags[0].name !== '') {
      return { tag: tags[0].name, pre: false };
    }
  } catch {
    // Badge remains hidden when neither endpoint can resolve a version.
  }
  return null;
}

function parseReleases(value: unknown): Release[] {
  if (!Array.isArray(value)) throw new Error('Invalid releases payload');
  const releases: Release[] = [];
  for (const raw of value) {
    if (!isObject(raw) || typeof raw.tag_name !== 'string' || raw.tag_name === '') continue;
    releases.push({
      id: typeof raw.id === 'number' ? raw.id : releases.length,
      tag_name: raw.tag_name,
      published_at: typeof raw.published_at === 'string' ? raw.published_at : '',
      html_url: safeHttpUrl(raw.html_url),
      body: typeof raw.body === 'string' ? raw.body : '',
    });
  }
  if (value.length && !releases.length) throw new Error('Invalid releases payload');
  return releases;
}

export async function getReleases(repo: string, serverOnly = false): Promise<Release[]> {
  try {
    const payload = await json(`/api/versions?repo=${encodeURIComponent(repo)}`);
    if (isObject(payload) && payload.unavailable !== true) return parseReleases(payload.releases);
    throw new Error('Release data unavailable');
  } catch (error) {
    if (serverOnly) throw error;
    // A 404, malformed server response, or missing route on a static site
    // must not suppress the standalone GitHub fallback.
  }
  return parseReleases(await json(`${repoPath(repo)}/releases?per_page=8`, GH));
}
