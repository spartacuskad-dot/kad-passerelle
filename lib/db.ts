// Base de données — Vercel Postgres (optionnel).
// Sans POSTGRES_URL, TOUTES les fonctions renvoient simplement
// "non disponible" et l'appli continue en mode local : les éléments,
// les espaces et les réglages sont alors sauvegardés dans le
// navigateur (localStorage), sur un seul appareil. Les rappels
// automatiques et la lecture du canal côté serveur ont besoin de la base.
//
// IMPORTANT : @vercel/postgres 0.10 est construit sur le pilote
// HTTP de Neon (@neondatabase/serverless) : il ne parle PAS le
// protocole Postgres TCP. Or la base créée dans Vercel est une
// base Prisma Postgres (db.prisma.io:5432), un vrai serveur
// Postgres TCP : @vercel/postgres lui renvoie
// "Unexpected server response: 404". On utilise donc le pilote
// classique `pg` (Pool TCP), qui parle bien à Prisma Postgres.
// Chaînes Prisma Postgres (vérifié par /api/db-diag) : toutes en
// postgres://, hôte db.prisma.io:5432, et DATABASE_URL_POOLED en
// pooled.db.prisma.io:5432 — on préfère la chaîne poolée, faite
// pour les fonctions serverless.
import { Pool } from "pg";

const connectionString =
  process.env.DATABASE_URL_POOLED ||
  process.env.POSTGRES_URL ||
  "";

export const hasDb = Boolean(connectionString);

// Pool unique, créé une seule fois. Délai de connexion de 5 s :
// sans lui, une base injoignable bloque la fonction 300 s.
let _pool: Pool | null = null;
function getPool(): Pool {
  if (!_pool) {
    _pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 2,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
    });
    _pool.on("error", () => { /* une connexion cassée ne doit pas faire planter la fonction */ });
  }
  return _pool;
}

// Même signature que le `sql` de @vercel/postgres : gabarit
// `sql\`SELECT ... \${val} ...\`` -> requête paramétrée
// ($1, $2, ...) qui renvoie { rows }.
export const sql: any = async (strings: TemplateStringsArray, ...values: any[]) => {
  let text = "";
  for (let i = 0; i < strings.length; i++) {
    text += strings[i];
    if (i < values.length) text += `$${i + 1}`;
  }
  return getPool().query(text, values);
};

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
  const pool = getPool();
  for (const stmt of TABLES) {
    await withTimeout(pool.query(stmt));
  }
}
