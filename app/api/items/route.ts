export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { hasDb, initDb, sql } from "@/lib/db";

// Éléments de la passerelle (messages, fichiers, photos, notes, liens,
// presse-papiers). Sans base de données, les données vivent dans le
// navigateur (localStorage) : ces routes renvoient alors noDb.
export async function GET() {
  if (!hasDb) return NextResponse.json({ ok: true, noDb: true, items: [], spaces: [], sites: [], notes: [], deleted: [] });
  await initDb();
  const items = await sql`SELECT id, type, text, title, file_name AS "fileName", file_size AS "fileSize", file_data AS "fileData", origin, space_id AS "spaceId", created_at AS "createdAt", favorite, pinned, archived, reminder_at AS "reminderAt", reminded, telegram_update_id AS "telegramUpdateId" FROM passerelle_items ORDER BY created_at DESC LIMIT 1000`;
  const spaces = await sql`SELECT id, name, protected FROM passerelle_spaces ORDER BY created_at ASC`;
  const sites = await sql`SELECT id, title, url, created_at AS "createdAt" FROM passerelle_sites ORDER BY created_at DESC`;
  const notes = await sql`SELECT id, title, content, parent_id AS "parentId", created_at AS "createdAt", updated_at AS "updatedAt" FROM passerelle_notes ORDER BY created_at ASC`;
  const deleted = await sql`SELECT id, label, type, deleted_at AS "deletedAt" FROM passerelle_deleted ORDER BY deleted_at DESC LIMIT 200`;
  const norm = (r: any) => ({ ...r, createdAt: Number(r.createdAt || 0), fileSize: Number(r.fileSize || 0), reminderAt: Number(r.reminderAt || 0), telegramUpdateId: Number(r.telegramUpdateId || 0) });
  return NextResponse.json({
    ok: true,
    items: items.rows.map(norm),
    spaces: spaces.rows,
    sites: sites.rows.map((r: any) => ({ ...r, createdAt: Number(r.createdAt || 0) })),
    notes: notes.rows.map((r: any) => ({ ...r, createdAt: Number(r.createdAt || 0), updatedAt: Number(r.updatedAt || 0) })),
    deleted: deleted.rows.map((r: any) => ({ ...r, deletedAt: Number(r.deletedAt || 0) })),
  });
}

// POST { kind: "item" | "space" | "site" | "note", ... } — crée ou remplace.
// DELETE ?kind=item&id=... — supprime (et trace dans l'historique).
export async function POST(req: NextRequest) {
  if (!hasDb) return NextResponse.json({ ok: true, noDb: true });
  const body = await req.json().catch(() => ({}));
  await initDb();
  if (body.kind === "item") {
    const it = body.item;
    await sql`INSERT INTO passerelle_items (id, type, text, title, file_name, file_size, file_data, origin, space_id, created_at, favorite, pinned, archived, reminder_at, reminded, telegram_update_id)
      VALUES (${it.id}, ${it.type}, ${it.text || ""}, ${it.title || ""}, ${it.fileName || ""}, ${Number(it.fileSize || 0)}, ${it.fileData || ""}, ${it.origin || "pc"}, ${it.spaceId || ""}, ${Number(it.createdAt || Date.now())}, ${Boolean(it.favorite)}, ${Boolean(it.pinned)}, ${Boolean(it.archived)}, ${Number(it.reminderAt || 0)}, ${Boolean(it.reminded)}, ${Number(it.telegramUpdateId || 0)})
      ON CONFLICT (id) DO UPDATE SET type = EXCLUDED.type, text = EXCLUDED.text, title = EXCLUDED.title, file_name = EXCLUDED.file_name, file_size = EXCLUDED.file_size, file_data = EXCLUDED.file_data, origin = EXCLUDED.origin, space_id = EXCLUDED.space_id, favorite = EXCLUDED.favorite, pinned = EXCLUDED.pinned, archived = EXCLUDED.archived, reminder_at = EXCLUDED.reminder_at, reminded = EXCLUDED.reminded`;
    return NextResponse.json({ ok: true });
  }
  if (body.kind === "space") {
    await sql`INSERT INTO passerelle_spaces (id, name, protected, created_at) VALUES (${body.space.id}, ${body.space.name}, ${Boolean(body.space.protected)}, ${Number(body.space.createdAt || Date.now())})
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, protected = EXCLUDED.protected`;
    return NextResponse.json({ ok: true });
  }
  if (body.kind === "site") {
    await sql`INSERT INTO passerelle_sites (id, title, url, created_at) VALUES (${body.site.id}, ${body.site.title}, ${body.site.url}, ${Number(body.site.createdAt || Date.now())})
      ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, url = EXCLUDED.url`;
    return NextResponse.json({ ok: true });
  }
  if (body.kind === "note") {
    await sql`INSERT INTO passerelle_notes (id, title, content, parent_id, created_at, updated_at) VALUES (${body.note.id}, ${body.note.title}, ${body.note.content || ""}, ${body.note.parentId || ""}, ${Number(body.note.createdAt || Date.now())}, ${Date.now()})
      ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, content = EXCLUDED.content, parent_id = EXCLUDED.parent_id, updated_at = ${Date.now()}`;
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ ok: false, error: "kind inconnu." }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  if (!hasDb) return NextResponse.json({ ok: true, noDb: true });
  const kind = req.nextUrl.searchParams.get("kind");
  const id = req.nextUrl.searchParams.get("id");
  await initDb();
  if (kind === "item" && id) {
    const q = await sql`SELECT title, type FROM passerelle_items WHERE id = ${id}`;
    if (q.rows[0]) await sql`INSERT INTO passerelle_deleted (label, type, deleted_at) VALUES (${q.rows[0].title || q.rows[0].type}, ${q.rows[0].type}, ${Date.now()})`;
    await sql`DELETE FROM passerelle_items WHERE id = ${id}`;
    return NextResponse.json({ ok: true });
  }
  if (kind === "space" && id) { await sql`DELETE FROM passerelle_spaces WHERE id = ${id}`; return NextResponse.json({ ok: true }); }
  if (kind === "site" && id) { await sql`DELETE FROM passerelle_sites WHERE id = ${id}`; return NextResponse.json({ ok: true }); }
  if (kind === "note" && id) { await sql`DELETE FROM passerelle_notes WHERE id = ${id}`; return NextResponse.json({ ok: true }); }
  if (kind === "deleted-all") { await sql`DELETE FROM passerelle_deleted`; return NextResponse.json({ ok: true }); }
  return NextResponse.json({ ok: false, error: "Paramètres manquants." }, { status: 400 });
}
