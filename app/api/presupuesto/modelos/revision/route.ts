import { NextRequest, NextResponse } from "next/server";
import { handle, readJson } from "../../../../../lib/presupuesto/routes";
import { revisionModelos } from "../../../../../lib/presupuesto/service";

export const dynamic = "force-dynamic";

/** { modelIds }: the reviewed versions and the links of these models (a POST because the list can be long). */
export async function POST(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await revisionModelos(ctx, await readJson(req))));
}
