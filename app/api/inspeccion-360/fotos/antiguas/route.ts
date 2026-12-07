import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../../lib/inspeccion-360/routes";
import { fotosAntiguas } from "../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** The photos still in the old folder structure of Trimble Connect, and where each goes (administrators). */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await fotosAntiguas(ctx)));
}
