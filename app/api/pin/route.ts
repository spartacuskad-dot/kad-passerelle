export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { hasDb, initDb, sql } from "@/lib/db";

// Code d'accès 4-8 chiffres, stocké uniquement sous forme de hash
// côté serveur, jamais en clair. La case « Ne plus demander » est
// aussi gardée côté serveur (skipAsk).
function hashPin(pin: string): string {
  return createHash("sha256").update(`kad-passerelle:${pin}`).digest("hex");
}

export async function GET() {
  if (!hasDb) return NextResponse.json({ ok: true, noDb: true, hasPin: false, skipAsk: false });
  await initDb();
  const q = await sql`SELECT pin_hash, skip_ask FROM passerelle_pin WHERE id = 1`;
  return NextResponse.json({ ok: true, hasPin: Boolean(q.rows[0]?.pin_hash), skipAsk: Boolean(q.rows[0]?.skip_ask) });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  // Vérifier un code : { action: "verify", pin }
  if (body.action === "verify") {
    if (!hasDb) return NextResponse.json({ ok: true, valid: true, note: "Sans base de données, le code est vérifié dans le navigateur." });
    await initDb();
    const q = await sql`SELECT pin_hash FROM passerelle_pin WHERE id = 1`;
    const stored = q.rows[0]?.pin_hash;
    if (!stored) return NextResponse.json({ ok: true, valid: true });
    return NextResponse.json({ ok: true, valid: stored === hashPin(String(body.pin || "")) });
  }
  // Définir / changer le code : { action: "set", pin } — pin vide = supprimer le code.
  if (body.action === "set") {
    const pin = String(body.pin || "");
    if (pin && !/^\d{4,8}$/.test(pin)) return NextResponse.json({ ok: false, error: "Le code doit avoir 4 à 8 chiffres." }, { status: 400 });
    if (!hasDb) return NextResponse.json({ ok: true, savedLocally: true });
    await initDb();
    await sql`INSERT INTO passerelle_pin (id, pin_hash) VALUES (1, ${pin ? hashPin(pin) : ""})
      ON CONFLICT (id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash`;
    return NextResponse.json({ ok: true });
  }
  // Case « Ne plus demander » : { action: "skip", skip: true/false }
  if (body.action === "skip") {
    if (!hasDb) return NextResponse.json({ ok: true, savedLocally: true });
    await initDb();
    await sql`INSERT INTO passerelle_pin (id, skip_ask) VALUES (1, ${Boolean(body.skip)})
      ON CONFLICT (id) DO UPDATE SET skip_ask = EXCLUDED.skip_ask`;
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ ok: false, error: "Action inconnue." }, { status: 400 });
}
