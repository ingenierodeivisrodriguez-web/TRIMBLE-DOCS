import { NextRequest, NextResponse } from "next/server";
import { verCarpeta, type TcExplorar } from "../../../../lib/publicar/explorar";
import { handle } from "../../../../lib/presupuesto/routes";
import { getFolderDetails, getProjectDetails, listFolderItems, listMyProjects, listRegionProjects, listRegions, resolveProjectBaseUrl } from "../../../../lib/trimbleApi";

export const dynamic = "force-dynamic";

/** ?folderId=: a folder of this project (its root without folderId), with the caller's own token. Read only. */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => {
    const t = ctx.accessToken;
    const tc: TcExplorar = {
      proyectos: () => listMyProjects(t),
      regiones: () => listRegions(t),
      proyectosDeRegion: (baseUrl) => listRegionProjects(baseUrl, t),
      baseUrl: (id) => resolveProjectBaseUrl(t, id),
      proyecto: (baseUrl, id) => getProjectDetails(baseUrl, t, id),
      carpeta: (baseUrl, folderId) => getFolderDetails(baseUrl, t, folderId),
      items: (baseUrl, folderId) => listFolderItems(baseUrl, t, folderId),
    };
    return NextResponse.json(await verCarpeta(tc, ctx.projectId, req.nextUrl.searchParams.get("folderId") || null));
  });
}
