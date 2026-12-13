import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { maintenanceFlag } from "@/lib/maintenance-flag";

const SESSION_COOKIE = "nexoratv_session";
const PROTECTED = ["/profil", "/admin"];

/**
 * Chemins toujours accessibles pendant le mode maintenance : la connexion
 * (pour que l'admin puisse se connecter), la page de maintenance elle-même,
 * et les routes techniques utilisées par les boîtiers/apps déjà installées
 * chez les clients (mise à jour de l'appli, playlists IPTV, webhooks, cron).
 */
const MAINTENANCE_ALLOW = [
  "/connexion",
  "/maintenance",
  "/newsletter",
  "/windows",
  "/api",
  "/apk",
  "/latest.apk",
  "/tv.apk",
];

async function currentRole(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token || !process.env.AUTH_SECRET) return null;
  try {
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(process.env.AUTH_SECRET),
    );
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

/**
 * Site de dev (déploiement Vercel « Preview », ex. dev.nexoratv.fr) : fermé
 * par un mot de passe navigateur (DEV_SITE_PASSWORD, identifiant libre).
 * Les routes /api restent ouvertes (webhooks, appli Windows), elles ont
 * leur propre authentification. Sans mot de passe défini, tout est bloqué.
 */
function devSiteGate(req: NextRequest): NextResponse | null {
  if (process.env.VERCEL_ENV !== "preview") return null;
  const { pathname } = req.nextUrl;
  if (pathname === "/api" || pathname.startsWith("/api/")) return null;

  const expected = process.env.DEV_SITE_PASSWORD;
  const header = req.headers.get("authorization") ?? "";
  if (expected && header.startsWith("Basic ")) {
    try {
      const decoded = atob(header.slice(6));
      const password = decoded.slice(decoded.indexOf(":") + 1);
      if (password === expected) return null;
    } catch {
      /* en-tête invalide */
    }
  }
  return new NextResponse("Site de développement NexoraTV : accès réservé.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="NexoraTV dev", charset="UTF-8"',
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

export async function middleware(req: NextRequest) {
  const gate = devSiteGate(req);
  if (gate) return gate;

  const { pathname } = req.nextUrl;
  const role = await currentRole(req);

  /* ---------- Mode maintenance (site fermé sauf admin) ---------- */
  // MAINTENANCE_MODE (Vercel, redéploiement) ou interrupteur en base
  // (/maintenance du bot Telegram, pris en compte en moins de 20 s).
  if (role !== "admin" && (process.env.MAINTENANCE_MODE === "true" || (await maintenanceFlag()))) {
    const allowed = MAINTENANCE_ALLOW.some(
      (p) => pathname === p || pathname.startsWith(p + "/"),
    );
    if (!allowed) {
      const url = req.nextUrl.clone();
      url.pathname = "/maintenance";
      url.search = "";
      return NextResponse.rewrite(url);
    }
  }

  /* ---------- Zones protégées (auth) ---------- */
  if (!PROTECTED.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return NextResponse.next();
  }

  if (!role) {
    const dest = pathname + req.nextUrl.search;
    const url = req.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = "";
    url.searchParams.set("next", dest);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // Runtime Node : nécessaire pour lire l'interrupteur de maintenance en base.
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
