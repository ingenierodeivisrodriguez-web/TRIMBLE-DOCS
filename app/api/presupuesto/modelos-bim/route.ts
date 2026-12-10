import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../lib/presupuesto/routes";
import { modelosBim } from "../../../../lib/presupuesto/service";
import { getFileDetails, resolveProjectBaseUrl } from "../../../../lib/trimbleApi";

export const dynamic = "force-dynamic";

/** The model files with elements linked to the budget, with their name and version (for the 3D viewer of the AI sequence). */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => {
    const baseUrl = await resolveProjectBaseUrl(ctx.accessToken, ctx.projectId);
    return NextResponse.json(
      await modelosBim(ctx, async (fileId) => {
        const f = await getFileDetails(baseUrl, ctx.accessToken, fileId);
        return { nombre: f.name, versionId: f.versionId };
      })
    );
  });
}
