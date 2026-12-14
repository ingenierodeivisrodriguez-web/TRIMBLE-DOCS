import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/presupuesto/routes";
import { activarFuenteRef } from "../../../../../lib/presupuesto/service";

export const dynamic = "force-dynamic";

/** { fuente, activo }: activates or deactivates a source of reference rendimientos. */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await activarFuenteRef(ctx, await readJson(req))));
}
