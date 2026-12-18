import { NextRequest, NextResponse } from "next/server";
import { chatProgramacionIA } from "../../../../../../lib/presupuesto/ia/servicio";
import { handle, readJson } from "../../../../../../lib/presupuesto/routes";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** { pregunta, contexto, historial }: the schedule assistant's chat (it only reads). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await chatProgramacionIA(ctx, await readJson(req))));
}
