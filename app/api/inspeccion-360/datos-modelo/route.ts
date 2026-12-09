import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/inspeccion-360/routes";
import { datosModelo, guardarDatosModelo } from "../../../../lib/inspeccion-360/datosModeloServicio";

export const dynamic = "force-dynamic";

/** The elements linked in the Presupuesto, the models with their discipline and how many were read. */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await datosModelo(ctx)));
}

/** { elementos: [...] }: one batch of what the 3D viewer read of the linked elements (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await guardarDatosModelo(ctx, await readJson(req))));
}
