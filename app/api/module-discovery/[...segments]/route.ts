import modules from "../modules.json";

export async function GET(_: Request, { params }: { params: Promise<{ segments: string[] }> }) {
  const { segments } = await params;
  const name = segments[0];
  if (!Object.prototype.hasOwnProperty.call(modules, name)) {
    return new Response("Unknown GoPorted module", { status: 404 });
  }
  const repo = modules[name as keyof typeof modules];
  const prefix = "goported.com/" + name;
  return new Response(
    `<!doctype html><html><head><meta name="go-import" content="${prefix} git ${repo}"></head><body>GoPorted module: ${prefix}</body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } },
  );
}
