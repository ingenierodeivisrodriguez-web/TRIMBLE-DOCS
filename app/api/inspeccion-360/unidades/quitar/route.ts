import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/inspeccion-360/routes";
import { quitarUnidad } from "../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** { clave, version, motivo }: the unit stops being in force; its towers are left without a unit (editors; nothing is deleted). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await quitarUnidad(ctx, await readJson(req))));
}
