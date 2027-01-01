import { observeRoute } from '../../../src/operationalTelemetry';
// app/api/health/route.ts — Next.js Route Handler port of api/health.js.
//
// Health probe for the go aggregator, reusing the shared ESM lib in
// /workspace/go/api/_lib:
//   GET /api/health      -> { ok: true, es: <boolean> }
//   OPTIONS preflight    -> 204
//
// The frontend uses this to detect a reachable, self-contained search API.
// Report the reachable search backend independently of the legacy es boolean.
import { searchBackend } from '../../../api/_lib/search';

import { getGraph, getSymbols, getParitySummary, getExamples } from '../../../api/_lib/data';
import { loadSecurity } from '../../../api/_lib/security';

// Run on the Node.js runtime (the shared lib reads process.env), and never
// pre-render / cache — every request reports live configuration state.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Max-Age': '86400',
};

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

async function handleGET(): Promise<Response> {
  // `ok` and `es` are the stable contract the frontend probe (src/api/graph.ts
  // hasApi()) depends on. The corpus counters below are additive diagnostics —
  // they make it possible to tell "functions are up but the data files did not
  // ship" apart from a healthy deploy, which the boolean alone cannot.
  //
  // Every read is defensive: a health probe must answer even when the data it
  // reports on is broken, and it must never echo an internal error (which would
  // disclose the deployment's filesystem layout).
  //
  // All five generated artifacts are covered, each in its own try/catch, so one
  // unreadable file still lets the others be reported. The loaders in
  // api/_lib/{data,security}.ts swallow read errors and degrade to empty
  // structures, so "missing" surfaces here as a zero counter rather than a
  // throw — which is exactly why the counters have to be folded into data.ok.
  let symbols = 0;
  let packages = 0;
  let libraries = 0;
  let generatedAt = '';
  let dataOk = true;
  try {
    symbols = getSymbols().length;
    const graph = getGraph();
    packages = graph.packages.length;
    libraries = graph.libraries.length;
    generatedAt = graph.generatedAt;
  } catch (err) {
    console.error('[health] failed to read bundled data', err);
    dataOk = false;
  }

  let parityLibraries = 0;
  try {
    parityLibraries = Object.keys(getParitySummary().libraries).length;
  } catch (err) {
    console.error('[health] failed to read parity data', err);
    dataOk = false;
  }

  let examples = 0;
  try {
    examples = Object.keys(getExamples()).length;
  } catch (err) {
    console.error('[health] failed to read examples data', err);
    dataOk = false;
  }

  // A zero finding count is a legitimate state for the security corpus (every
  // advisory could be fixed), so presence is judged by the generator's stamp:
  // scripts/build-security-data.ts always writes `generatedAt`, and the loader
  // only yields '' when the file is missing or malformed.
  let securityFindings = 0;
  let securityGeneratedAt = '';
  try {
    const security = loadSecurity();
    securityFindings = security.findings.length;
    securityGeneratedAt = security.generatedAt;
  } catch (err) {
    console.error('[health] failed to read security data', err);
    dataOk = false;
  }

  return Response.json(
    {
      ok: true,
      es: false, // Legacy Elasticsearch indicator.
      search: await searchBackend(),
      data: {
        ok:
          dataOk &&
          symbols > 0 &&
          packages > 0 &&
          parityLibraries > 0 &&
          examples > 0 &&
          securityGeneratedAt !== '',
        symbols,
        packages,
        libraries,
        parityLibraries,
        examples,
        securityFindings,
        generatedAt,
        securityGeneratedAt,
      },
    },
    {
      headers: {
        ...CORS_HEADERS,
        'Cache-Control': 'no-store',
      },
    }
  );
}

export const GET = observeRoute('/api/health', 'GET', handleGET);
