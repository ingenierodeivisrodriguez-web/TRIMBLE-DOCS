import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../lib/presupuesto/routes";
import { getHistorial } from "../../../../lib/presupuesto/service";

export const dynamic = "force-dynamic";

/** ?itemId=: a partida's change history and its resources' price changes, newest first. */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await getHistorial(ctx, req.nextUrl.searchParams.get("itemId"))));
}
