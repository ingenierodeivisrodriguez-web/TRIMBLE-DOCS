import { NextRequest } from "next/server";
import { handle } from "../../../../../../lib/inspeccion-360/routes";
import { imagenPlano } from "../../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** The plan's image (a plan is never changed: a new one gets a new id, so it can be kept a day). */
export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  return handle(req, async (ctx) => new Response((await imagenPlano(ctx, id)) as BodyInit, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } }));
}
