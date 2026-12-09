import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { pedirVista } from "../../../../lib/inspeccion-360/vistasServicio";

export const dynamic = "force-dynamic";

/** { titulo, elementos: [{ modelId, guid }] }: what this person's 3D viewer panel must highlight when it opens. */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await pedirVista(ctx, await readJson(req))));
}
