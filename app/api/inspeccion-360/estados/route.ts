import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { cambiarEstado, estadosVigentes } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await estadosVigentes(ctx)));
}

// A state and % changed by hand from the element's history.
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await cambiarEstado(ctx, await readJson(req))));
}
