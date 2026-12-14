import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../../lib/presupuesto/routes";
import { consultarElementosActividad } from "../../../../../../lib/presupuesto/service";

export const dynamic = "force-dynamic";

/** { actividadIds?: [...], ifcGuids?: [...] }: the elements of some activities, or the activities of some elements. */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await consultarElementosActividad(ctx, await readJson(req))));
}
