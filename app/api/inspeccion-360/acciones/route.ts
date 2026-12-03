import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../lib/inspeccion-360/routes";
import { accionesDelProyecto } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** Every action pinned on the project's photos, with the date of each photo. */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await accionesDelProyecto(ctx)));
}
