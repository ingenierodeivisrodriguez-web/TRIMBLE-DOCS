import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../../lib/inspeccion-360/routes";
import { analisisDeCaptura, analizarCaptura } from "../../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";
// The model looks at 8 views of the photo: it can take most of a minute.
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handle(req, async (ctx) => NextResponse.json(await analisisDeCaptura(ctx, id)));
}

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handle(req, async (ctx) => NextResponse.json(await analizarCaptura(ctx, id, await readJson(req))));
}
