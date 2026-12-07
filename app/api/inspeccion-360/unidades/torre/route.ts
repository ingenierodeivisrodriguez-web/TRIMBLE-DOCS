import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/inspeccion-360/routes";
import { guardarTorre } from "../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** { torre, nombre, unidad, version }: a tower code's name and the constructive unit it belongs to (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await guardarTorre(ctx, await readJson(req))));
}
