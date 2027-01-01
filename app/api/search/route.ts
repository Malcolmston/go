import { observeRoute } from '../../../src/operationalTelemetry';
// Query the deployed D1 index, with the bundled corpus as a fallback.
import { queryTokens } from '../../../api/_lib/bm25';
import { searchDocumentation } from '../../../api/_lib/search';
import { parseSearchParams } from './params';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

async function handleGET(req: Request): Promise<Response> {
  const { q, first, library, kinds } = parseSearchParams(new URL(req.url).searchParams);
  const startedAt = Date.now();
  try {
    const { hits, backend } = await searchDocumentation(q, first, { library, kinds });
    return Response.json({
      hits, backend, total: hits.length,
      tookMs: Date.now() - startedAt, reranked: false, matchedTerms: queryTokens(q),
    }, { headers: {
      ...CORS_HEADERS,
      'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
    } });
  } catch (err) {
    console.error('[search] corpus unavailable', err);
    return Response.json(
      { error: 'search_unavailable', hits: [], backend: 'none', total: 0 },
      { status: 503, headers: { ...CORS_HEADERS, 'Cache-Control': 'no-store' } },
    );
  }
}

export const GET = observeRoute('/api/search', 'GET', handleGET);
