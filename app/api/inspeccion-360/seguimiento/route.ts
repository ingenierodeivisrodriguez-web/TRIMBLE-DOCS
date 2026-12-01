import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../lib/inspeccion-360/routes";
import { seguimiento } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return handle(req, async (ctx) => NextResponse.json(await seguimiento(ctx, { capturaId: q.get("capturaId"), peso: q.get("peso"), incluir: q.get("incluir") })));
}
