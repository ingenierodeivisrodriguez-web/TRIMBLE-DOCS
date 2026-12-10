import { NextRequest, NextResponse } from "next/server";
import { proponerPartidasBimIA } from "../../../../../../lib/presupuesto/ia/servicio";
import { handle, readJson } from "../../../../../../lib/presupuesto/routes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** { grupos, partidas }: for each type of BIM element without partida, the partida the assistant proposes (a person confirms). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await proponerPartidasBimIA(ctx, await readJson(req))));
}
