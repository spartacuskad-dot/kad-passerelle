export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { botToken, normalizeChatId, telegramGetChat, telegramGetChatMember, telegramGetMe } from "@/lib/telegram";

// POST /api/sources/test { name, chatId }
// Teste une source du Canal (canal ou groupe) sans poster de message :
// le bot doit en être membre (administrateur dans un canal).
export async function POST(req: NextRequest) {
  const token = botToken();
  if (!token) return NextResponse.json({ ok: false, error: "TELEGRAM_BOT_TOKEN n'est pas défini." });
  const { chatId } = await req.json().catch(() => ({}));
  const id = normalizeChatId(chatId || "");
  const chat = await telegramGetChat(token, id);
  if (!chat?.ok) return NextResponse.json({ ok: false, error: `Chat introuvable : ${chat?.description || "vérifie l'identifiant."}` });
  const me = await telegramGetMe(token);
  const botId = me?.result?.id;
  let member = null;
  if (botId) member = await telegramGetChatMember(token, id, botId);
  const isMember = member?.ok;
  return NextResponse.json({
    ok: true, chat: { title: chat.result?.title, type: chat.result?.type, id: chat.result?.id },
    botIsMember: Boolean(isMember),
    botStatus: member?.result?.status || null,
    hint: isMember ? "Le bot est bien membre de cette source." : "Le bot n'apparaît pas comme membre de cet échange : ajoute @kad777bot dedans (administrateur dans un canal ; membre ou administrateur dans un groupe), puis reteste.",
  });
}
