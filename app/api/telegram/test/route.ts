export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { botToken, maskToken, normalizeChatId, telegramGetChat, telegramGetMe } from "@/lib/telegram";

// POST /api/telegram/test  { chatId }
// Vérifie le token (variable d'environnement, côté serveur) puis
// l'accès au canal, SANS poster de message. Ne renvoie jamais le token.
export async function POST(req: NextRequest) {
  const token = botToken();
  if (!token) {
    return NextResponse.json({ ok: false, configured: false, error: "TELEGRAM_BOT_TOKEN n'est pas défini dans les variables d'environnement Vercel." });
  }
  const { chatId } = await req.json().catch(() => ({}));
  const me = await telegramGetMe(token);
  if (!me?.ok) {
    return NextResponse.json({ ok: false, configured: true, error: `Token invalide : ${me?.description || "Telegram n'a pas répondu."}` });
  }
  const chat = await telegramGetChat(token, normalizeChatId(chatId || process.env.TELEGRAM_CHAT_ID || ""));
  if (!chat?.ok) {
    return NextResponse.json({ ok: false, configured: true, bot: me.result, error: `Canal inaccessible : ${chat?.description || "vérifie l'identifiant du canal et que le bot y est administrateur."}` });
  }
  return NextResponse.json({
    ok: true, configured: true,
    bot: { username: me.result?.username, name: me.result?.first_name },
    chat: { title: chat.result?.title, type: chat.result?.type, id: chat.result?.id },
    tokenMasked: maskToken(token),
  });
}
