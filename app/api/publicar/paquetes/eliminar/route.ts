import { NextRequest, NextResponse } from "next/server";
import { eliminarPaquete } from "../../../../../lib/publicar/paquetes";
import { handle, readJson } from "../../../../../lib/publicar/routes";

export const dynamic = "force-dynamic";

/** { id }: takes a package off the list (it's deactivated, never deleted). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await eliminarPaquete(ctx, await readJson(req))));
}
