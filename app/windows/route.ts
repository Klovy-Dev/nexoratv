import { NextResponse, type NextRequest } from "next/server";

/**
 * Lien court de téléchargement de l'appli Windows : https://nexoratv.fr/windows
 * → redirige vers l'installateur sur Cloudflare R2 (APP_WINDOWS_URL),
 * sinon vers la page Télécharger.
 */
export function GET(req: NextRequest) {
  const target = process.env.APP_WINDOWS_URL || new URL("/telecharger", req.url).toString();
  return NextResponse.redirect(target, { status: 302 });
}
