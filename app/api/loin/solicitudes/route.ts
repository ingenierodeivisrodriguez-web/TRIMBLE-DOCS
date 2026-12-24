import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../lib/loin/routes";
import { crearSolicitud, getSolicitudes, retirarSolicitud } from "../../../../lib/loin/service";

export const dynamic = "force-dynamic";

/** Every correction asked in the project, in force and withdrawn. */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await getSolicitudes(ctx)));
}

/** { id, etapaId, ifcGuid, parametroId, elementoId, objeto, modelo, responsable, fechaLimite, texto }: asks for a correction. */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await crearSolicitud(ctx, await readJson(req))));
}

/** { id }: withdraws a request (it is never deleted). */
export async function PUT(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await retirarSolicitud(ctx, await readJson(req))));
}
