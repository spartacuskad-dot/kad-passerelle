export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";

// GET /api/cron/sync — appelé toutes les 6 heures par le cron Vercel
// (voir vercel.json). Il déclenche simplement la lecture du canal :
// la route /api/canal fait le vrai travail (getUpdates + stockage).
// Nécessite TELEGRAM_BOT_TOKEN ; sans base, rien n'est conservé côté serveur.
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}` && !req.headers.get("x-vercel-cron")) {
    return NextResponse.json({ ok: false, error: "Non autorisé." }, { status: 401 });
  }
  const base = req.nextUrl.origin;
  try {
    const res = await fetch(`${base}/api/canal`);
    const data = await res.json().catch(() => ({}));
    return NextResponse.json({ ok: true, fetched: data.fetched ?? 0, total: data.total ?? 0 });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: String(e?.message || e) }, { status: 500 });
  }
}
