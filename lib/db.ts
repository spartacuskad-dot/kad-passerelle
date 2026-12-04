// Base de données — Vercel Postgres (optionnel).
// Sans POSTGRES_URL, TOUTES les fonctions renvoient simplement
// "non disponible" et l'appli continue en mode local : les éléments,
// les espaces et les réglages sont alors sauvegardés dans le
// navigateur (localStorage), sur un seul appareil. Les rappels
// automatiques et la lecture du canal côté serveur ont besoin de la base.
import { sql } from "@vercel/postgres";

export const hasDb = Boolean(process.env.POSTGRES_URL);

export async function initDb(): Promise<void> {
  if (!hasDb) return;
  await sql`
    CREATE TABLE IF NOT EXISTS passerelle_settings (
      id INT PRIMARY KEY DEFAULT 1,
      channel_name TEXT, chat_id TEXT, updated_at BIGINT
    );
    CREATE TABLE IF NOT EXISTS passerelle_items (
      id TEXT PRIMARY KEY, type TEXT, text TEXT, title TEXT,
      file_name TEXT, file_size BIGINT, file_data TEXT,
      origin TEXT, space_id TEXT, created_at BIGINT,
      favorite BOOLEAN DEFAULT FALSE, pinned BOOLEAN DEFAULT FALSE,
      archived BOOLEAN DEFAULT FALSE, reminder_at BIGINT DEFAULT 0,
      reminded BOOLEAN DEFAULT FALSE, telegram_update_id BIGINT DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS passerelle_spaces (
      id TEXT PRIMARY KEY, name TEXT, protected BOOLEAN DEFAULT FALSE, created_at BIGINT
    );
    CREATE TABLE IF NOT EXISTS passerelle_deleted (
      id SERIAL PRIMARY KEY, label TEXT, type TEXT, deleted_at BIGINT
    );
    CREATE TABLE IF NOT EXISTS passerelle_sites (
      id TEXT PRIMARY KEY, title TEXT, url TEXT, created_at BIGINT
    );
    CREATE TABLE IF NOT EXISTS passerelle_notes (
      id TEXT PRIMARY KEY, title TEXT, content TEXT, parent_id TEXT, created_at BIGINT, updated_at BIGINT
    );
    CREATE TABLE IF NOT EXISTS passerelle_pin (
      id INT PRIMARY KEY DEFAULT 1, pin_hash TEXT, skip_ask BOOLEAN DEFAULT FALSE
    );
    CREATE TABLE IF NOT EXISTS telegram_state (
      id INT PRIMARY KEY DEFAULT 1, last_update_id BIGINT DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS send_history (
      id SERIAL PRIMARY KEY, label TEXT, destination TEXT,
      method TEXT, ok BOOLEAN, detail TEXT, sent_at BIGINT
    );
  `;
}

export { sql };
