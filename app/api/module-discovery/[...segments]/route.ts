import { observeRoute } from '../../../../src/operationalTelemetry';
import modules from "../modules.json";

function metadata(prefix: string, origin: string, vcs: "git" | "mod" = "git") {
  return new Response(
    `<!doctype html><html><head><meta name="go-import" content="${prefix} ${vcs} ${origin}"></head><body>GoPorted module: ${prefix}</body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } },
  );
}

async function handleGET(_: Request, { params }: { params: Promise<{ segments: string[] }> }) {
  const { segments } = await params;
  const name = segments[0];
  if (Object.prototype.hasOwnProperty.call(modules, name)) {
    return metadata("goported.com/" + name, modules[name as keyof typeof modules]);
  }
  // Only the GoPorted-operated Git registry is consulted. GitHub-backed names
  // above always win. Nothing here imports, runs, or follows submitted URLs.
  if (process.env.GOPORTED_FIRST_PARTY_GIT !== 'true' || !/^[a-z0-9][a-z0-9_-]{0,62}$/.test(name ?? '')) {
    return new Response("Unknown GoPorted module", { status: 404 });
  }
  try {
    const response = await fetch(`https://git.goported.com/v1/repositories/${encodeURIComponent(name)}`, {
      headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(3000),
      next: { revalidate: 300 },
    });
    if (response.status === 404) return new Response("Unknown GoPorted module", { status: 404 });
    if (!response.ok) return new Response("Module registry unavailable", { status: 503 });
    const contentLength = response.headers.get('Content-Length');
    if (contentLength !== null && Number(contentLength) > 65536) return new Response("Module registry unavailable", { status: 503 });
    const record = await response.json() as { name?: string; module?: string; gitUrl?: string };
    const prefix = `goported.com/${name}`;
    const repo = `https://git.goported.com/${name}.git`;
    if (record.name !== name || record.module !== prefix || record.gitUrl !== repo) {
      return new Response("Unknown GoPorted module", { status: 404 });
    }
    // First-party versions are immutable registry artifacts tied to Git tags.
    // Use the standard Go module proxy discovery variant for these names.
    return metadata(prefix, "https://registry.goported.com", "mod");
  } catch {
    return new Response("Module registry unavailable", { status: 503 });
  }
}

export const GET = observeRoute('/api/module-discovery', 'GET', handleGET);
