import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/inspeccion-360/routes";
import { renombrarPiso } from "../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** { torre, piso, nuevaTorre, nuevoPiso }: renames a floor; its points change code (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await renombrarPiso(ctx, await readJson(req))));
}
