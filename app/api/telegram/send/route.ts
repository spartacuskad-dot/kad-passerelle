export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { botToken, normalizeChatId, telegramSendMessage } from "@/lib/telegram";
import { hasDb, initDb, sql } from "@/lib/db";

// POST /api/telegram/send  { chatId?, text, label? }
// Envoie un message via le bot (canal ou contact qui a démarré le bot).
// Le token reste côté serveur.
export async function POST(req: NextRequest) {
  const token = botToken();
  if (!token) {
    return NextResponse.json({ ok: false, error: "TELEGRAM_BOT_TOKEN n'est pas défini." }, { status: 500 });
  }
  const { chatId, text, label } = await req.json().catch(() => ({}));
  const dest = normalizeChatId(chatId || process.env.TELEGRAM_CHAT_ID || "");
  if (!text) return NextResponse.json({ ok: false, error: "Texte manquant." }, { status: 400 });
  const res = await telegramSendMessage(token, dest, text);
  if (hasDb) {
    try {
      await initDb();
      await sql`INSERT INTO send_history (label, destination, method, ok, detail, sent_at)
        VALUES (${label || ""}, ${dest}, 'bot', ${Boolean(res?.ok)}, ${res?.ok ? "Envoyé via le relais serveur" : (res?.description || "Échec")}, ${Date.now()})`;
    } catch { /* l'envoi reste valable même si l'historique ne s'enregistre pas */ }
  }
  if (!res?.ok) return NextResponse.json({ ok: false, error: res?.description || "Telegram n'a pas répondu." }, { status: 502 });
  return NextResponse.json({ ok: true, messageId: res.result?.message_id });
}
