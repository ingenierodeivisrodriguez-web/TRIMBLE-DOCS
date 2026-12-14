import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/presupuesto/routes";
import { guardarElementosActividad } from "../../../../../lib/presupuesto/service";

export const dynamic = "force-dynamic";

/** { actividadId, upsert: [{ ifcGuid, modelId }], remove: [ifcGuid] }: the model elements an activity builds. */
export async function PUT(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await guardarElementosActividad(ctx, await readJson(req))));
}
