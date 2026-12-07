import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../../../lib/inspeccion-360/routes";
import { copiarPlanoACde } from "../../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";
// The plan (up to a few MB) is copied from Supabase to Trimble Connect's storage.
export const maxDuration = 120;

type Params = { params: Promise<{ id: string }> };

/** Copies the floor's plan in force to «<carpeta> / _Configuracion_y_Planos» in Trimble Connect. */
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handle(req, async (ctx) => NextResponse.json(await copiarPlanoACde(ctx, id)));
}
