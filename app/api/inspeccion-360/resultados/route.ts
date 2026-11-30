import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { validarResultados } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

// A person accepts or corrects the AI's proposals.
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await validarResultados(ctx, await readJson(req))));
}
