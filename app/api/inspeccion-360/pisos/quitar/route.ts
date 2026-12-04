import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/inspeccion-360/routes";
import { quitarPiso } from "../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** { torre, piso, motivo }: removes a floor without active points (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await quitarPiso(ctx, await readJson(req))));
}
