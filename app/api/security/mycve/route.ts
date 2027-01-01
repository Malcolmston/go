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
  const project = await read('https://api.mycve.io/v1/projects/' + id, {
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

export async function GET() {
  const [catalog, project] = await Promise.all([catalogSync(), publicCounts()]);
  const ttl = catalog && project.state !== 'unavailable' ? 300 : 30;
  return Response.json({ catalog, project }, {
    headers: { 'Cache-Control': 'public, max-age=' + ttl + ', s-maxage=' + ttl },
  });
}
