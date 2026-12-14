import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/presupuesto/routes";
import { marcarModeloRevisado } from "../../../../../lib/presupuesto/service";

export const dynamic = "force-dynamic";

/** { modelId, versionId, resumen }: marks a model's version as reviewed. */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await marcarModeloRevisado(ctx, await readJson(req))));
}
