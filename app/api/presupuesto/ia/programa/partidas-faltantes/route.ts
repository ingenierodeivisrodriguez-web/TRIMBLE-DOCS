import { NextRequest, NextResponse } from "next/server";
import { proponerPartidasFaltantesIA } from "../../../../../../lib/presupuesto/ia/servicio";
import { handle, readJson } from "../../../../../../lib/presupuesto/routes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** { contexto, tipos, presupuesto, catalogo }: the partidas the assistant proposes for the chosen kinds of activity (a person accepts each one). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await proponerPartidasFaltantesIA(ctx, await readJson(req))));
}
