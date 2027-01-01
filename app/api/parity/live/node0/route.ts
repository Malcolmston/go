import { handleLiveRun } from '../../../../../api/_lib/live-parity';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function POST(request:Request){return handleLiveRun(request,'node0');}
