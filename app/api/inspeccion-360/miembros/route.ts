import { NextRequest, NextResponse } from "next/server";
import { handle } from "../../../../lib/inspeccion-360/routes";
import { projectContacts } from "../../../../lib/propiedades/caller";
import { ServiceError } from "../../../../lib/propiedades/service";
import { estado } from "../../../../lib/inspeccion-360/service";

export const dynamic = "force-dynamic";

/** The project's people: to choose the editors (administrators) and the addressee of an action (editors). */
export async function GET(req: NextRequest) {
  return handle(req, async (ctx) => {
    const { caller, projectId, accessToken } = ctx;
    if (!caller.isAdmin && !(await estado(ctx)).puedeEditar) throw new ServiceError("Solo los administradores y los editores de Inspección 360° ven el equipo del proyecto.", 403, "sin-permiso");
    const { users } = await projectContacts(accessToken, projectId);
    return NextResponse.json(users.filter((u) => !u.pending).map((u) => ({ id: u.id, nombre: u.name })));
  });
}
