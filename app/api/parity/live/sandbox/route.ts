import { handleLiveRun } from '../../../../../api/_lib/live-parity';
import { runSandbox } from '../../../../../api/_lib/live-parity-sandbox';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=130;
export async function POST(request:Request){return handleLiveRun(request,'sandbox',runSandbox);}
