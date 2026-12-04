// Base de données — Vercel Postgres (optionnel).
// Sans POSTGRES_URL, TOUTES les fonctions renvoient simplement
// "non disponible" et l'appli continue en mode local : les éléments,
// les espaces et les réglages sont alors sauvegardés dans le
// navigateur (localStorage), sur un seul appareil. Les rappels
// automatiques et la lecture du canal côté serveur ont besoin de la base.
//
// Correctif connexion Prisma Postgres : la chaîne POSTGRES_URL fournie
// par Prisma est une connexion DIRECTE. Le client `sql` par défaut de
// @vercel/postgres refuse les connexions directes
// ("invalid_connection_string: This connection string is meant to be
// used with a direct connection... try createClient() instead").
// On utilise donc createClient() avec cette chaîne directe, comme
// l'erreur elle-même le suggère. La chaîne poolée
// (DATABASE_URL_POOLED) est utilisée en priorité quand elle existe.
import { createClient } from "@vercel/postgres";

// On utilise POSTGRES_URL (connexion directe postgres://) : les
// variables DATABASE_URL / DATABASE_URL_POOLED fournies par Prisma
// sont des URL prisma+postgres:// (Prisma Accelerate), illisibles
// par le pilote postgres classique — avec elles, la connexion
// reste bloquée sans jamais répondre.
const connectionString = process.env.POSTGRES_URL || "";

export const hasDb = Boolean(connectionString);

// Client créé paresseusement, à la première requête seulement :
// rien n'est créé à l'import du module, donc le build Vercel
// (qui importe les routes pour les analyser) ne touche jamais
// à la base et ne peut pas rester bloqué dessus.
let _client: any = null;
function getClient(): any {
  if (!_client) _client = createClient({ connectionString });
  return _client;
}

export const sql: any = async (strings: TemplateStringsArray, ...values: any[]) =>
  getClient().sql(strings, ...values);

const TABLES: string[] = [
  `CREATE TABLE IF NOT EXISTS passerelle_settings (
    id INT PRIMARY KEY DEFAULT 1,
    channel_name TEXT, chat_id TEXT, updated_at BIGINT
  )`,
  `CREATE TABLE IF NOT EXISTS passerelle_items (
    id TEXT PRIMARY KEY, type TEXT, text TEXT, title TEXT,
    file_name TEXT, file_size BIGINT, file_data TEXT,
    origin TEXT, space_id TEXT, created_at BIGINT,
    favorite BOOLEAN DEFAULT FALSE, pinned BOOLEAN DEFAULT FALSE,
    archived BOOLEAN DEFAULT FALSE, reminder_at BIGINT DEFAULT 0,
    reminded BOOLEAN DEFAULT FALSE, telegram_update_id BIGINT DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS passerelle_spaces (
    id TEXT PRIMARY KEY, name TEXT, protected BOOLEAN DEFAULT FALSE, created_at BIGINT
  )`,
  `CREATE TABLE IF NOT EXISTS passerelle_deleted (
    id SERIAL PRIMARY KEY, label TEXT, type TEXT, deleted_at BIGINT
  )`,
  `CREATE TABLE IF NOT EXISTS passerelle_sites (
    id TEXT PRIMARY KEY, title TEXT, url TEXT, created_at BIGINT
  )`,
  `CREATE TABLE IF NOT EXISTS passerelle_notes (
    id TEXT PRIMARY KEY, title TEXT, content TEXT, parent_id TEXT, created_at BIGINT, updated_at BIGINT
  )`,
  `CREATE TABLE IF NOT EXISTS passerelle_pin (
    id INT PRIMARY KEY DEFAULT 1, pin_hash TEXT, skip_ask BOOLEAN DEFAULT FALSE
  )`,
  `CREATE TABLE IF NOT EXISTS telegram_state (
    id INT PRIMARY KEY DEFAULT 1, last_update_id BIGINT DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS send_history (
    id SERIAL PRIMARY KEY, label TEXT, destination TEXT,
    method TEXT, ok BOOLEAN, detail TEXT, sent_at BIGINT
  )`,
];

// La base Prisma ne répond parfois jamais (connexion bloquée) :
// sans délai maximum, la fonction Vercel attend 300 s puis coupe.
// On limite chaque requête à 5 s : en cas de blocage, l'erreur
// remonte vite et l'appelant peut utiliser son repli (par exemple
// les réglages renvoient les variables d'environnement).
export function withTimeout<T>(p: Promise<T>, ms = 5000): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_resolve, reject) =>
      setTimeout(() => reject(new Error("Base de donnees : delai depasse (5 s)")), ms)
    ),
  ]);
}

export async function initDb(): Promise<void> {
  if (!hasDb) return;
  // Une requête par table : une seule requête multi-instructions
  // n'est pas acceptée par le pilote.
  for (const stmt of TABLES) {
    await withTimeout(getClient().query(stmt));
  }
}
