export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { hasDb, initDb, sql, withTimeout } from "@/lib/db";
import { maskToken } from "@/lib/telegram";

// Réglages Telegram côté serveur (canal + identifiant).
// Le TOKEN, lui, ne passe JAMAIS par ici : il vient uniquement de la
// variable d'environnement TELEGRAM_BOT_TOKEN sur Vercel.
//
// La base Prisma peut ne jamais répondre : on construit donc la
// réponse d'abord depuis les variables d'environnement, et on ne
// lit la base que pour affiner, avec un délai de 2 s maximum.
// Les réglages répondent donc en moins de ~2 s, même base en panne,
// et n'affichent jamais "Token non configuré" à tort.
export async function GET() {
  const envReply = {
    ok: true,
    configured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    channelName: process.env.TELEGRAM_CHANNEL_NAME || "MesconfigsKad",
    chatId: process.env.TELEGRAM_CHAT_ID || "-1005771383158",
    tokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN),
    tokenMasked: maskToken(process.env.TELEGRAM_BOT_TOKEN || ""),
  };
  if (!hasDb) {
    return NextResponse.json({ ...envReply, noDb: true });
  }
  try {
    const rows: any = await withTimeout(
      (async () => {
        await initDb();
        const q: any = await sql`SELECT channel_name, chat_id FROM passerelle_settings WHERE id = 1`;
        return q.rows;
      })(),
      2000
    );
    return NextResponse.json({
      ...envReply,
      channelName: rows[0]?.channel_name || envReply.channelName,
      chatId: rows[0]?.chat_id || envReply.chatId,
    });
  } catch (e) {
    return NextResponse.json({
      ...envReply,
      dbError: String((e as Error)?.message || e),
    });
  }
}

export async function POST(req: NextRequest) {
  const { channelName, chatId } = await req.json().catch(() => ({}));
  if (!hasDb) return NextResponse.json({ ok: true, savedLocally: true, note: "Sans base de données, ces réglages sont gardés dans le navigateur." });
  try {
    await withTimeout(
      (async () => {
        await initDb();
        await sql`INSERT INTO passerelle_settings (id, channel_name, chat_id, updated_at)
          VALUES (1, ${channelName || ""}, ${chatId || ""}, ${Date.now()})
          ON CONFLICT (id) DO UPDATE SET channel_name = EXCLUDED.channel_name, chat_id = EXCLUDED.chat_id, updated_at = EXCLUDED.updated_at`;
      })(),
      5000
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true, savedLocally: true, note: "Base injoignable : ces réglages sont gardés dans le navigateur." });
  }
}
