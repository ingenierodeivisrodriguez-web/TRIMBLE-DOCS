import { NextRequest, NextResponse } from "next/server";
import { proponerFamiliasBimIA } from "../../../../../../lib/presupuesto/ia/servicio";
import { handle, readJson } from "../../../../../../lib/presupuesto/routes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** { familias, partidas }: the partidas each family of BIM elements still lacks (a person accepts each one). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await proponerFamiliasBimIA(ctx, await readJson(req))));
}
