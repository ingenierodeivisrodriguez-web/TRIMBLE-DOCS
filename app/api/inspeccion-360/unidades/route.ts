import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { guardarUnidad, unidadesDelProyecto } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** The constructive units and towers in force (bloque 12). */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await unidadesDelProyecto(ctx)));
}

/** { clave, tipo, nombre, orden, version }: creates or changes a constructive unit (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await guardarUnidad(ctx, await readJson(req))));
}
