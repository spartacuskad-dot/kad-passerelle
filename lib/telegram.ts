// Appels à l'API Telegram — CÔTÉ SERVEUR UNIQUEMENT.
// Le token vient de la variable d'environnement TELEGRAM_BOT_TOKEN
// (Vercel > Settings > Environment Variables).
// Le token n'est JAMAIS renvoyé au navigateur, jamais mis dans un
// fichier exporté, jamais écrit dans les logs.
// Important : les appels utilisent des POST JSON (les POST en format
// formulaire restent bloqués sans réponse, comme constaté en 2026).
// Les réponses sont décodées en UTF-8 explicite depuis les octets
// bruts (TextDecoder) pour ne pas perdre les emojis ni l'arabe.
const API = "https://api.telegram.org";

export function botToken(): string {
  return process.env.TELEGRAM_BOT_TOKEN || "";
}

/** Décode une réponse Telegram en UTF-8 explicite (emojis, arabe). */
export async function decodeTelegramResponse(res: Response): Promise<any> {
  const buf = await res.arrayBuffer();
  const text = new TextDecoder("utf-8").decode(buf);
  try { return JSON.parse(text); } catch { return null; }
}

async function tg(method: string, token: string, body: Record<string, unknown>) {
  const res = await fetch(`${API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await decodeTelegramResponse(res);
  return data as { ok?: boolean; result?: any; description?: string; error_code?: number } | null;
}

export async function telegramGetMe(token: string) {
  return tg("getMe", token, {});
}
export async function telegramGetChat(token: string, chatId: string) {
  return tg("getChat", token, { chat_id: chatId });
}
export async function telegramGetChatMember(token: string, chatId: string, userId: number) {
  return tg("getChatMember", token, { chat_id: chatId, user_id: userId });
}
export async function telegramSendMessage(token: string, chatId: string, text: string) {
  return tg("sendMessage", token, { chat_id: chatId, text, parse_mode: "HTML" });
}
export async function telegramGetUpdates(token: string, offset?: number) {
  return tg("getUpdates", token, { offset, timeout: 0, allowed_updates: ["channel_post", "message"] });
}
export async function telegramGetFile(token: string, fileId: string) {
  return tg("getFile", token, { file_id: fileId });
}
/** Télécharge un fichier Telegram (photo, document, vocal...) et le
 *  rend en base64 (data URL). Limité à 2 Mo pour ne pas saturer la base. */
export async function telegramDownloadFile(token: string, filePath: string, mime: string): Promise<string | null> {
  try {
    const res = await fetch(`${API}/file/bot${token}/${filePath}`);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 2 * 1024 * 1024) return null;
    const b64 = Buffer.from(buf).toString("base64");
    return `data:${mime || "application/octet-stream"};base64,${b64}`;
  } catch { return null; }
}

/** Normalise un identifiant de canal : "100..." devient "-100...". */
export function normalizeChatId(raw: string): string {
  const v = (raw || "").trim();
  if (/^100\d+$/.test(v)) return `-${v}`;
  return v;
}

/** Masque un token pour l'affichage : ne montre que les 4 derniers caractères. */
export function maskToken(token: string): string {
  if (!token) return "";
  return `••••${token.slice(-4)}`;
}
