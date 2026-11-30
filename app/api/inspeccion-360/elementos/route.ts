import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { buscarElementos, elementosDelProyecto } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

// Every element linked to a point (for «Colores por punto»).
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await elementosDelProyecto(ctx)));
}

// POST (not GET): a lookup can carry thousands of GUIDs.
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await buscarElementos(ctx, await readJson(req))));
}
