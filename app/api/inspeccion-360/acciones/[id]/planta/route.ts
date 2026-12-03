import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../../lib/inspeccion-360/routes";
import { ubicarAccionEnPlanta } from "../../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** { version, planta?: {x, y} | null, yaw?, pitch? }: where the action is on the floor map and the photo (editors). */
export async function PUT(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handle(req, async (ctx) => NextResponse.json(await ubicarAccionEnPlanta(ctx, id, await readJson(req))));
}
