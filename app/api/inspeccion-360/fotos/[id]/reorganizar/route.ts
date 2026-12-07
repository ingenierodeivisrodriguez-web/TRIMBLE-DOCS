import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../../../lib/inspeccion-360/routes";
import { reorganizarFoto } from "../../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";
// An old photo (up to 60 MB) is read from Trimble Connect and uploaded again to its new folder.
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

/** Copies one old photo to «<carpeta> / torre / piso / unidad» with the new name; the original stays where it was (administrators). */
export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handle(req, async (ctx) => NextResponse.json(await reorganizarFoto(ctx, id)));
}
