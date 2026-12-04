export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { hasDb, initDb, sql, withTimeout } from "@/lib/db";
import { maskToken } from "@/lib/telegram";

// Réglages Telegram côté serveur (canal + identifiant).
// Le TOKEN, lui, ne passe JAMAIS par ici : il vient uniquement de la
// variable d'environnement TELEGRAM_BOT_TOKEN sur Vercel.
export async function GET() {
  if (!hasDb) {
    return NextResponse.json({ ok: true, noDb: true, configured: Boolean(process.env.TELEGRAM_BOT_TOKEN), channelName: process.env.TELEGRAM_CHANNEL_NAME || "MesconfigsKad", chatId: process.env.TELEGRAM_CHAT_ID || "-1005771383158", tokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN), tokenMasked: maskToken(process.env.TELEGRAM_BOT_TOKEN || "") });
  }
  // Si la base est en panne, on ne doit pas afficher
  // "Token non configuré" à tort : le token vient des variables
  // d'environnement, pas de la base. On renvoie donc les valeurs
  // d'environnement en repli.
  try {
    await withTimeout(initDb(), 5000);
    const q: any = await withTimeout(sql`SELECT channel_name, chat_id FROM passerelle_settings WHERE id = 1`, 4000);
    const rows = q.rows;
    return NextResponse.json({
      ok: true, configured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      channelName: rows[0]?.channel_name || process.env.TELEGRAM_CHANNEL_NAME || "MesconfigsKad",
      chatId: rows[0]?.chat_id || process.env.TELEGRAM_CHAT_ID || "-1005771383158",
      tokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      tokenMasked: maskToken(process.env.TELEGRAM_BOT_TOKEN || ""),
    });
  } catch (e) {
    return NextResponse.json({
      ok: true, configured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      channelName: process.env.TELEGRAM_CHANNEL_NAME || "MesconfigsKad",
      chatId: process.env.TELEGRAM_CHAT_ID || "-1005771383158",
      tokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
      tokenMasked: maskToken(process.env.TELEGRAM_BOT_TOKEN || ""),
      dbError: String((e as Error)?.message || e),
    });
  }
}

export async function POST(req: NextRequest) {
  const { channelName, chatId } = await req.json().catch(() => ({}));
  if (!hasDb) return NextResponse.json({ ok: true, savedLocally: true, note: "Sans base de données, ces réglages sont gardés dans le navigateur." });
  await initDb();
  await sql`INSERT INTO passerelle_settings (id, channel_name, chat_id, updated_at)
    VALUES (1, ${channelName || ""}, ${chatId || ""}, ${Date.now()})
    ON CONFLICT (id) DO UPDATE SET channel_name = EXCLUDED.channel_name, chat_id = EXCLUDED.chat_id, updated_at = EXCLUDED.updated_at`;
  return NextResponse.json({ ok: true });
}
