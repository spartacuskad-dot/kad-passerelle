export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { botToken, normalizeChatId, telegramDownloadFile, telegramGetFile, telegramGetUpdates } from "@/lib/telegram";
import { hasDb, initDb, sql } from "@/lib/db";

// GET /api/canal — lit les nouveaux messages Telegram (getUpdates) et
// renvoie les messages stockés, plus récents d'abord.
// Limite honnête : Telegram ne rend que les nouveaux messages (~24 h),
// jamais l'ancien historique. Les réponses sont décodées en UTF-8
// explicite (emojis, arabe). Les stickers animés arrivent comme des
// « stickers » sans texte : leur caractère emoji est importé. Les
// photos, GIF, vidéos, vocaux et audios sont importés aussi.
export async function GET() {
  const token = botToken();
  if (!token) {
    return NextResponse.json({ ok: false, configured: false, error: "TELEGRAM_BOT_TOKEN n'est pas défini.", messages: [], total: 0, fetched: 0 });
  }
  const channelName = process.env.TELEGRAM_CHANNEL_NAME || "MesconfigsKad";
  const channelChatId = normalizeChatId(process.env.TELEGRAM_CHAT_ID || "-1005771383158");
  let offset: number | undefined;
  let fetched = 0;
  if (hasDb) {
    try {
      await initDb();
      const q = await sql`SELECT MAX(last_update_id) AS m FROM telegram_state`;
      offset = q.rows[0]?.m ? Number(q.rows[0].m) + 1 : undefined;
    } catch { /* on continue sans offset */ }
  }
  const upd = await telegramGetUpdates(token, offset);
  const fresh: any[] = [];
  if (upd?.ok && Array.isArray(upd.result)) {
    for (const u of upd.result) {
      const post = u.channel_post || u.message;
      if (!post) continue;
      let text = post.text || post.caption || "";
      let type = "message";
      let fileName = "";
      let fileData: string | null = null;
      // Sticker / emoji animé : pas de texte, mais un caractère emoji.
      if (post.sticker) { type = "message"; text = post.sticker.emoji || "😀"; }
      if (post.photo && Array.isArray(post.photo)) {
        type = "photo";
        const best = post.photo[post.photo.length - 1];
        const gf = await telegramGetFile(token, best.file_id);
        if (gf?.ok) fileData = await telegramDownloadFile(token, gf.result.file_path, "image/jpeg");
        fileName = `photo-telegram-${u.update_id}.jpg`;
      } else if (post.document) {
        type = "file";
        fileName = post.document.file_name || `document-${u.update_id}`;
        const gf = await telegramGetFile(token, post.document.file_id);
        if (gf?.ok) fileData = await telegramDownloadFile(token, gf.result.file_path, post.document.mime_type || "application/octet-stream");
      } else if (post.video || post.animation) {
        type = "file";
        fileName = post.video?.file_name || `video-${u.update_id}.mp4`;
      } else if (post.voice || post.audio) {
        type = "file";
        fileName = post.voice ? `vocal-${u.update_id}.ogg` : `audio-${u.update_id}.mp3`;
      }
      const item = {
        id: `tg-${u.update_id}`, type, text, title: text.split("\n")[0].slice(0, 80),
        fileName, fileSize: 0, fileData, origin: "telegram",
        spaceId: type === "photo" ? "photos" : type === "file" ? "files" : "messages",
        createdAt: (post.date || 0) * 1000, favorite: false, pinned: false,
        archived: false, reminderAt: 0, reminded: false, telegramUpdateId: u.update_id,
      };
      fresh.push(item);
      if (hasDb) {
        try {
          await sql`INSERT INTO passerelle_items (id, type, text, title, file_name, file_size, file_data, origin, space_id, created_at, telegram_update_id)
            VALUES (${item.id}, ${item.type}, ${item.text}, ${item.title}, ${item.fileName}, ${item.fileSize}, ${item.fileData}, ${item.origin}, ${item.spaceId}, ${item.createdAt}, ${item.telegramUpdateId})
            ON CONFLICT (id) DO NOTHING`;
          await sql`INSERT INTO telegram_state (id, last_update_id) VALUES (1, ${u.update_id})
            ON CONFLICT (id) DO UPDATE SET last_update_id = GREATEST(telegram_state.last_update_id, ${u.update_id})`;
        } catch { /* doublon ignoré */ }
      }
    }
    fetched = fresh.length;
  }
  let stored: any[] = fresh;
  if (hasDb) {
    try {
      const q = await sql`SELECT id, type, text, title, file_name AS "fileName", file_size AS "fileSize", file_data AS "fileData", origin, space_id AS "spaceId", created_at AS "createdAt", favorite, pinned, archived, reminder_at AS "reminderAt", reminded, telegram_update_id AS "telegramUpdateId" FROM passerelle_items WHERE archived = FALSE ORDER BY created_at DESC LIMIT 500`;
      stored = q.rows.map((r: any) => ({ ...r, createdAt: Number(r.createdAt), fileSize: Number(r.fileSize || 0), reminderAt: Number(r.reminderAt || 0), telegramUpdateId: Number(r.telegramUpdateId || 0) }));
    } catch { stored = fresh; }
  }
  return NextResponse.json({ ok: true, configured: true, messages: stored, total: stored.length, fetched, channelName, channelChatId });
}
