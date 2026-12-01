import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../../lib/inspeccion-360/routes";
import { historialElemento } from "../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

// What the AI saw of an element at each date, and its validated states (?modelId=…&guid=…).
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return handle(req, async (ctx) => NextResponse.json(await historialElemento(ctx, { modelId: q.get("modelId"), guid: q.get("guid") })));
}
