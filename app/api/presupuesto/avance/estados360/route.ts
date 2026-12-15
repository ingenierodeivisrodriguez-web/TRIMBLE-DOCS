import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../../lib/presupuesto/routes";
import { estados360 } from "../../../../../lib/presupuesto/servicioAvance";

export const dynamic = "force-dynamic";

/** ?fecha=YYYY-MM-DD: the states validated in 360° photos up to the day and the 360° points (Programación's 3D panel). */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await estados360(ctx, req.nextUrl.searchParams.get("fecha"))));
}
