export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { botToken, normalizeChatId, telegramSendMessage } from "@/lib/telegram";
import { hasDb, initDb, sql } from "@/lib/db";

// GET /api/cron/reminders — appelé tous les jours à 09:24 par le cron
// Vercel (voir vercel.json). Envoie dans MesconfigsKad les rappels
// posés sur des notes ou des liens, une seule fois chacun.
// Nécessite la base de données et TELEGRAM_BOT_TOKEN.
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}` && !req.headers.get("x-vercel-cron")) {
    return NextResponse.json({ ok: false, error: "Non autorisé." }, { status: 401 });
  }
  if (!hasDb) return NextResponse.json({ ok: false, error: "Base de données absente : les rappels ont besoin de Vercel Postgres." });
  const token = botToken();
  if (!token) return NextResponse.json({ ok: false, error: "TELEGRAM_BOT_TOKEN absent." });
  await initDb();
  const chatId = normalizeChatId(process.env.TELEGRAM_CHAT_ID || "-1005771383158");
  const q = await sql`SELECT * FROM passerelle_items WHERE reminder_at > 0 AND reminded = FALSE AND reminder_at <= ${Date.now()}`;
  let sent = 0;
  for (const it of q.rows as any[]) {
    const r = await telegramSendMessage(token, chatId, `⏰ Rappel Kad Passerelle : ${it.title || it.text || it.type}`);
    if (r?.ok) { sent++; await sql`UPDATE passerelle_items SET reminded = TRUE WHERE id = ${it.id}`; }
  }
  return NextResponse.json({ ok: true, checked: q.rows.length, sent });
}
