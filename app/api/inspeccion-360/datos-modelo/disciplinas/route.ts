import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/inspeccion-360/routes";
import { guardarDisciplinas } from "../../../../../lib/inspeccion-360/datosModeloServicio";

export const dynamic = "force-dynamic";

/** { cambios: [{ modelId, nombre, disciplina, version }] }: the discipline of some models (editors). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await guardarDisciplinas(ctx, await readJson(req))));
}
