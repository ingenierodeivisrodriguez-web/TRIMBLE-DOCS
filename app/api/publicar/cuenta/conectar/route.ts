import { NextRequest, NextResponse } from "next/server";
import { conectarPareja } from "../../../../../lib/publicar/parejas";
import { cuentaDeps, handle, readJson } from "../../../../../lib/publicar/routes";

export const dynamic = "force-dynamic";

/** { origen, destino }: the Trimble sign-in address to connect the caller's own account for that pair (they must belong to both). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await conectarPareja(ctx, cuentaDeps(), await readJson(req))));
}
