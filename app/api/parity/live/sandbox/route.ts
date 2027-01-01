import { observeRoute } from '../../../../../src/operationalTelemetry';
import { handleLiveRun } from '../../../../../api/_lib/live-parity';
import { runSandbox } from '../../../../../api/_lib/live-parity-sandbox';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=130;
async function handlePOST(request:Request){return handleLiveRun(request,'sandbox',runSandbox);}

export const POST = observeRoute('/api/parity/live/sandbox', 'POST', handlePOST);
