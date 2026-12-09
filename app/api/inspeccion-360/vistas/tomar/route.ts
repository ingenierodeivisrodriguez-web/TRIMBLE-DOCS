import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../../lib/inspeccion-360/routes";
import { tomarVista } from "../../../../../lib/inspeccion-360/vistasServicio";

export const dynamic = "force-dynamic";

/** The viewer panel takes, once, what this person asked to highlight from the project's page. */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await tomarVista(ctx)));
}
