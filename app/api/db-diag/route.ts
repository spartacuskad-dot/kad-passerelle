export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { Pool } from "pg";

// Diagnostic temporaire : dit quelle chaîne de connexion Vercel
// fonctionne, sans jamais afficher la valeur secrète.
// Pour chaque variable : présente, longueur, schéma (postgres://,
// prisma+postgres://...), hôte masqué, et résultat d'un SELECT 1
// avec un délai de 5 s.
function describe(name: string) {
  const v = process.env[name] || "";
  if (!v) return { name, present: false };
  const scheme = v.split("://")[0];
  let host = "";
  try {
    const afterAt = v.split("@").pop() || "";
    host = afterAt.split("/")[0].split("?")[0];
  } catch { host = "?"; }
  return { name, present: true, length: v.length, scheme, host };
}

async function tryOne(name: string) {
  const v = process.env[name] || "";
  if (!v) return { name, skipped: true };
  let pool: Pool | null = null;
  try {
    pool = new Pool({ connectionString: v, ssl: { rejectUnauthorized: false }, max: 1, connectionTimeoutMillis: 5000 });
    const p = pool.query("SELECT 1 AS one");
    const res: any = await Promise.race([
      p,
      new Promise((_r, reject) => setTimeout(() => reject(new Error("delai 5 s")), 5000)),
    ]);
    return { name, ok: true, one: res?.rows?.[0]?.one };
  } catch (e: any) {
    return { name, ok: false, error: String(e?.message || e).slice(0, 200) };
  } finally {
    try { await pool?.end(); } catch { /* ignore */ }
  }
}

export async function GET() {
  const names = ["POSTGRES_URL", "DATABASE_URL", "DATABASE_URL_POOLED", "PRISMA_DATABASE_URL"];
  const vars = names.map(describe);
  const tests = [];
  for (const n of names) tests.push(await tryOne(n));
  return NextResponse.json({ ok: true, vars, tests });
}
