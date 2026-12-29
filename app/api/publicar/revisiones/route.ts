import { NextRequest, NextResponse } from "next/server";
import { revisionAutomatica, revisarVencidas } from "../../../../lib/publicar/automatico";
import { tecnicoCon } from "../../../../lib/publicar/routes";
import { publicarStore } from "../../../../lib/publicar/store";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Reviews the periodic publications whose date came, without anybody opening
 * the extension. Off unless AUTO_SYNC_CRON_ENABLED is "true", and not in
 * vercel.json: turning it on is the owner's decision. While it's off, they
 * are reviewed when someone opens the extension. Only with CRON_SECRET.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }
  if (!revisionAutomatica(process.env.AUTO_SYNC_CRON_ENABLED)) return NextResponse.json({ activa: false });
  try {
    const store = publicarStore();
    return NextResponse.json({ activa: true, ...(await revisarVencidas(store, (par) => tecnicoCon(store, par))) });
  } catch (err) {
    console.error("[publicar] revisión automática:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error desconocido." }, { status: 500 });
  }
}
