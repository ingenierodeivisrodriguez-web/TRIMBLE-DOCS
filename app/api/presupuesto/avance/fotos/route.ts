import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../../lib/presupuesto/routes";
import { avanceDeFotos } from "../../../../../lib/presupuesto/servicioAvance";

export const dynamic = "force-dynamic";

/** ?fecha=YYYY-MM-DD&peso=50: each baseline task's % by the states validated in the 360° photos. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return handle(req, async (ctx) => NextResponse.json(await avanceDeFotos(ctx, q.get("fecha"), q.get("peso"))));
}
