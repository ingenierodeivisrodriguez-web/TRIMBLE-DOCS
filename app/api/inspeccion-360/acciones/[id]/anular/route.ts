import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../../lib/inspeccion-360/routes";
import { anularAccion } from "../../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** { version, motivo }: cancels an action (editors). */
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handle(req, async (ctx) => NextResponse.json(await anularAccion(ctx, id, await readJson(req))));
}
