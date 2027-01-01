import { observeRoute } from '../../../../../src/operationalTelemetry';
import { handleLiveRun } from '../../../../../api/_lib/live-parity';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
async function handlePOST(request:Request){return handleLiveRun(request,'node1');}

export const POST = observeRoute('/api/parity/live/node1', 'POST', handlePOST);
