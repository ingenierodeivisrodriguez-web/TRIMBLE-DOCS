import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/inspeccion-360/routes";
import { editarAccion } from "../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** { version, …datos }: changes an action (editors; its addressee only the state). */
export async function PUT(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handle(req, async (ctx) => NextResponse.json(await editarAccion(ctx, id, await readJson(req))));
}
