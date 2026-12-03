import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../../lib/inspeccion-360/routes";
import { accionesDePunto, crearAccion } from "../../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** The actions pinned on the point's photos. */
export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handle(req, async (ctx) => NextResponse.json(await accionesDePunto(ctx, id)));
}

/** A new action on one of the point's photos (editors). */
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handle(req, async (ctx) => NextResponse.json(await crearAccion(ctx, id, await readJson(req))));
}
