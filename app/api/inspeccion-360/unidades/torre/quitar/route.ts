import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../../lib/inspeccion-360/routes";
import { quitarTorre } from "../../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** { torre, version, motivo }: the tower code goes back to no name, sigla or unit (editors; nothing is deleted). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await quitarTorre(ctx, await readJson(req))));
}
