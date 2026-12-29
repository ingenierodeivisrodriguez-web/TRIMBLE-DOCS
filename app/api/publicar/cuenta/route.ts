import { NextRequest, NextResponse } from "next/server";
import { getParejas } from "../../../../lib/publicar/parejas";
import { cuentaDeps, handle } from "../../../../lib/publicar/routes";

export const dynamic = "force-dynamic";

/** The pairs of projects of this one and the account that copies in each; ?origen=&destino=: only that pair. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return handle(req, async (ctx) => NextResponse.json(await getParejas(ctx, cuentaDeps(), { origen: q.get("origen"), destino: q.get("destino") })));
}
