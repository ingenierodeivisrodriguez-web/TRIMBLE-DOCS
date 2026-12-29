import { NextRequest, NextResponse } from "next/server";
import { desconectarPareja } from "../../../../../lib/publicar/parejas";
import { cuentaDeps, handle, readJson } from "../../../../../lib/publicar/routes";

export const dynamic = "force-dynamic";

/** { origen, destino, general? }: disconnects the account of a pair (who connected it, or an administrator), or the general one. */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await desconectarPareja(ctx, cuentaDeps(), await readJson(req))));
}
