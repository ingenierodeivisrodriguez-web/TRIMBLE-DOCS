import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/inspeccion-360/routes";
import { quitarUnidad } from "../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** { torre, version, motivo }: the code goes back to «sin unidad» (editors; nothing is deleted). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await quitarUnidad(ctx, await readJson(req))));
}
