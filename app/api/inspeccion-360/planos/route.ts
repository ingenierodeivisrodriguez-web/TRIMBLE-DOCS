import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { planoDePiso, subirPlano } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** ?torre=&piso=: the floor's background plan in force, or null. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return handle(req, async (ctx) => NextResponse.json(await planoDePiso(ctx, q.get("torre"), q.get("piso"))));
}

/** A new background plan for a floor (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await subirPlano(ctx, await readJson(req))));
}
