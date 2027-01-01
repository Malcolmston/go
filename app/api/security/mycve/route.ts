import { observeRoute } from '../../../../src/operationalTelemetry';
import snapshot from '../../../security/mycve-snapshot.json';
import { publicAdvisories } from '../../../../api/_lib/mycve';

// Keep MyCVE credentials and private project metadata on the server. The
// public catalog sync time is independent of a project's own report.
export const dynamic = 'force-dynamic';

async function read(url: string, headers?: Record<string, string>) {
  try {
    const response = await fetch(url, {
      headers, signal: AbortSignal.timeout(4000), redirect: 'error', cache: 'no-store',
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function catalogSync() {
  const data = await read('https://mycve.io/api/health');
  const sync = data?.cve_sync;
  if (typeof sync?.last_success_at !== 'string' || typeof sync.stale !== 'boolean') return null;
  const time = Date.parse(sync.last_success_at);
  return Number.isFinite(time) ? { syncedAt: new Date(time).toISOString(), stale: sync.stale } : null;
}

async function publicCounts() {
  // This ID explicitly opts a single project's severity totals into publication.
  // Do not accept a project, workspace or URL from the browser.
  const id = process.env.MYCVE_PUBLIC_PROJECT_ID;
  if (!id) return { state: 'private' as const };
  const workspace = process.env.MYCVE_WORKSPACE_ID;
  const token = process.env.MYCVE_TOKEN;
  const unavailable = { state: 'unavailable' as const };
  if (!workspace || !token || !/^[1-9]\d*$/.test(id) || !/^[1-9]\d*$/.test(workspace)) return unavailable;
  const project = await read('https://mycve.io/api/v1/projects/' + id, {
    Authorization: 'Bearer ' + token, 'X-Mycve-Workspace': workspace,
  });
  if (String(project?.workspace_id) !== workspace || String(project?.id) !== id || !project.open) {
    return unavailable;
  }
  if (!Number.isSafeInteger(project.asset_count) || project.asset_count < 1) return unavailable;

  const { critical, high, medium, low, none } = project.open;
  const values = [critical, high, medium, low, none];
  if (values.some(n => !Number.isSafeInteger(n) || n < 0)) return unavailable;
  return { state: 'published' as const, open: { critical, high, medium, low, none } };
}

async function catalogFeed() {
  const token = process.env.MYCVE_CATALOG_TOKEN;
  if (!token) return snapshot;
  const cache = (globalThis.caches as (CacheStorage & { default?: Cache }) | undefined)?.default;
  // Cache only the shared catalog. Project counts never enter this key.
  const key = 'https://goported.com/api/security/mycve?cache=published-v1';
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) return await hit.json();
    } catch { /* fall through to MyCVE */ }
  }
  const data = await read('https://mycve.io/api/v1/cves?limit=24', {
    Authorization: 'Bearer ' + token,
  });
  const issues = publicAdvisories(data?.data);
  if (!issues.length) return snapshot;
  const feed = { source: 'live', fetchedAt: new Date().toISOString(), issues };
  if (cache) {
    try {
      await cache.put(key, Response.json(feed, { headers: { 'Cache-Control': 'public, max-age=300' } }));
    } catch { /* still return the fresh response */ }
  }
  return feed;
}

async function handleGET() {
  const [catalog, project, feed] = await Promise.all([catalogSync(), publicCounts(), catalogFeed()]);
  const ttl = catalog && project.state !== 'unavailable' && feed.source === 'live' ? 300 : 30;
  return Response.json({ catalog, project, feed }, {
    headers: { 'Cache-Control': 'public, max-age=' + ttl + ', s-maxage=' + ttl },
  });
}

export const GET = observeRoute('/api/security/mycve', 'GET', handleGET);
