import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { asociarPiso, referenciasDePisos } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** The reference element in force of every floor. */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await referenciasDePisos(ctx)));
}

/** { torre, piso, refs, nombre, caja, version }: the element(s) of the 3D model that say where a floor is (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await asociarPiso(ctx, await readJson(req))));
}
