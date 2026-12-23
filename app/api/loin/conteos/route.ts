import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../lib/loin/routes";
import { getConteos } from "../../../../lib/loin/service";

export const dynamic = "force-dynamic";

/** The numbers beside the tabs: disciplines, elements, cells that require something and saved audits. */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await getConteos(ctx)));
}
