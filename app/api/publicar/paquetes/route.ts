import { NextRequest, NextResponse } from "next/server";
import { getPaquetes, guardarPaquete } from "../../../../lib/publicar/paquetes";
import { handle, readJson } from "../../../../lib/publicar/routes";

export const dynamic = "force-dynamic";

/** The packages saved in this project. */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await getPaquetes(ctx)));
}

/** { id?, nombre, elementos, destino, carpetaId, proposito, frecuencia }: creates a package, or changes one. */
export async function PUT(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await guardarPaquete(ctx, await readJson(req))));
}
