import { observeRoute } from '../../../../../src/operationalTelemetry';
import { publicCatalog } from '../../../../../api/_lib/live-parity';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function handleGET(){
  return Response.json({runners:await publicCatalog()},{headers:{'Cache-Control':'no-store'}});
}

export const GET = observeRoute('/api/parity/live/catalog', 'GET', handleGET);
