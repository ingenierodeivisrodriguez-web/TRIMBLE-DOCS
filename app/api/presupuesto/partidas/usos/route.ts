import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/presupuesto/routes";
import { usosDePartidas } from "../../../../../lib/presupuesto/service";

export const dynamic = "force-dynamic";

/** { itemIds: [...] }: which of these partidas Compras or Control de Obra keep by their id (read only). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await usosDePartidas(ctx, await readJson(req))));
}
