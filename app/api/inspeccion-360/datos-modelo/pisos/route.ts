import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../../lib/inspeccion-360/routes";
import { actualizarPisosModelo } from "../../../../../lib/inspeccion-360/datosModeloServicio";

export const dynamic = "force-dynamic";

/** Gives the stored elements the floor the reference floors give today (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await actualizarPisosModelo(ctx)));
}
