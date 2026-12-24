import { NextRequest, NextResponse } from "next/server";
import { projectContacts } from "../../../../lib/propiedades/caller";
import { handle } from "../../../../lib/loin/routes";
import { getContactos } from "../../../../lib/loin/service";

export const dynamic = "force-dynamic";

/** The project's people and groups: to choose the editors, or who must correct something (administrators and editors). */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => NextResponse.json(await getContactos(ctx, () => projectContacts(ctx.accessToken, ctx.projectId))));
}
