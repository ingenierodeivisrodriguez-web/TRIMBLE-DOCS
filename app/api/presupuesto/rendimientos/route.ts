import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/presupuesto/routes";
import { getRendimientosRef, guardarRendimientosRef } from "../../../../lib/presupuesto/service";

export const dynamic = "force-dynamic";

/** The base project's reference rendimientos. */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await getRendimientosRef(ctx)));
}

/** { filas }: adds or updates reference rendimientos (from the owner's Excel). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await guardarRendimientosRef(ctx, await readJson(req))));
}
