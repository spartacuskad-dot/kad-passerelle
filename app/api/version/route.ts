export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { APP_BUILD, APP_NAME, APP_VERSION } from "@/lib/version";

// Version de l'application : pour savoir quelle version tourne sur le site.
// Affiche aussi le commit Git du déploiement Vercel (7 premiers caractères).
export async function GET() {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA || "";
  return NextResponse.json({
    ok: true,
    app: APP_NAME,
    version: APP_VERSION,
    build: APP_BUILD,
    label: `Version ${APP_VERSION} — Build ${APP_BUILD}`,
    commit: sha ? sha.slice(0, 7) : null,
    environment: process.env.VERCEL_ENV || "local",
  });
}
