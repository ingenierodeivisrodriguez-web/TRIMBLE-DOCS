import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../../lib/presupuesto/routes";
import { capturas360 } from "../../../../../lib/presupuesto/servicioAvance";

export const dynamic = "force-dynamic";

/** ?puntos=<id>,<id>: the ready 360° photos of those points, newest first (Programación's «Capturas 360°»). */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await capturas360(ctx, req.nextUrl.searchParams.get("puntos"))));
}
