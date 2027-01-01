import { publicCatalog } from '../../../../../api/_lib/live-parity';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){
  return Response.json({runners:await publicCatalog()},{headers:{'Cache-Control':'no-store'}});
}
