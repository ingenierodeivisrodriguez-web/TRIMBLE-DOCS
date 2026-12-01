import { NextRequest } from "next/server";
import { handle } from "../../../../../../../lib/inspeccion-360/routes";
import { vistaAnalisis } from "../../../../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; n: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const { id, n } = await params;
  return handle(req, async (ctx) => {
    const bytes = await vistaAnalisis(ctx, id, Number(n), req.nextUrl.searchParams.get("cual") === "anterior" ? "anterior" : "actual");
    return new Response(bytes as BodyInit, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
  });
}
