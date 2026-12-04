import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { guardarUnidad, unidadesDelProyecto } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** The constructive units in force (bloque 11). */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await unidadesDelProyecto(ctx)));
}

/** { torre, tipo, nombre, orden, version }: a tower code's unit (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await guardarUnidad(ctx, await readJson(req))));
}
