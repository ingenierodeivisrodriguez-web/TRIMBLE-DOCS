import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { planoDePiso, planosDelProyecto, subirPlano } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** ?torre=&piso=: the floor's background plan in force, or null; without them, every floor's plan in force. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return handle(req, async (ctx) => NextResponse.json(q.has("torre") || q.has("piso") ? await planoDePiso(ctx, q.get("torre"), q.get("piso")) : await planosDelProyecto(ctx)));
}

/** A new background plan for a floor (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await subirPlano(ctx, await readJson(req))));
}
