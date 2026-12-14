import { NextRequest, NextResponse } from "next/server";
import { emparejarRendimientosIA } from "../../../../../lib/presupuesto/ia/servicio";
import { handle, readJson } from "../../../../../lib/presupuesto/routes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** { partidas: [{ descripcion, unidad, candidatos }] }: the reference row the assistant matches to each partida (a person decides). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await emparejarRendimientosIA(ctx, await readJson(req))));
}
