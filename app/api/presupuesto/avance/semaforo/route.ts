import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../../lib/presupuesto/routes";
import { semaforoProgramacion } from "../../../../../lib/presupuesto/servicioAvance";

export const dynamic = "force-dynamic";

/** ?fecha=YYYY-MM-DD&peso=50: Programación's traffic light, each baseline activity by its validated 360° photos. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return handle(req, async (ctx) => NextResponse.json(await semaforoProgramacion(ctx, q.get("fecha"), q.get("peso"))));
}
