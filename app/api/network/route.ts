export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { getServers } from "node:dns";

// GET /api/network
// Renvoie l'adresse IP PUBLIQUE du visiteur (lue dans les en-têtes de la
// requête) et les serveurs DNS utilisés par LE SERVEUR (pas ceux de
// l'utilisateur : un navigateur ne les expose pas).
// L'IP n'est jamais stockée ni journalisée : elle est lue, renvoyée, oubliée.
// Limite honnête : sur le web, on ne peut pas connaître l'adresse IP LOCALE
// de l'utilisateur ni ses DNS — seule une application desktop peut les lire.
export async function GET(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",").map((s) => s.trim()).find(Boolean) || "";
  const ip = first || req.headers.get("x-real-ip") || "";
  let dnsServers: string[] = [];
  try {
    dnsServers = getServers();
  } catch {
    dnsServers = [];
  }
  return NextResponse.json({
    ok: true,
    ip: ip || null,
    dnsServers,
    dnsNote: "server",
  });
}
