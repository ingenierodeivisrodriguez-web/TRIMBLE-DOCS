import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { buscarElementos } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

// POST (not GET): a lookup can carry thousands of GUIDs.
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await buscarElementos(ctx, await readJson(req))));
}
