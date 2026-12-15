import { NextRequest, NextResponse } from "next/server";
import { revisarSecuenciaIA } from "../../../../../../lib/presupuesto/ia/servicio";
import { handle, readJson } from "../../../../../../lib/presupuesto/routes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** { contexto, actividades }: the assistant reviews the schedule's sequence (a person accepts each suggestion on the Gantt). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await revisarSecuenciaIA(ctx, await readJson(req))));
}
