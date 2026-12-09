import { NextRequest, NextResponse } from "next/server";
import { curvaS } from "../../../../lib/inspeccion-360/curvaSServicio";
import { handle } from "../../../../lib/inspeccion-360/routes";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await curvaS(ctx)));
}
