import { NextResponse, type NextRequest } from "next/server";
import { clientIp, getCurrentUser } from "@/lib/auth";
import { isEmail } from "@/lib/validation";
import {
  VISITOR_COOKIE,
  addClientMessage,
  cleanBody,
  createThread,
  markReadByClient,
  messagesOf,
  newVisitorToken,
  supportHours,
  supportOnline,
  threadForUser,
  threadForVisitor,
  tooManyMessages,
  tooManyNewThreads,
  type Thread,
} from "@/lib/support";

export const dynamic = "force-dynamic";

async function currentThread(req: NextRequest): Promise<{ thread: Thread | null; userId: number | null }> {
  const user = await getCurrentUser();
  if (user) return { thread: await threadForUser(user.id), userId: user.id };
  const token = req.cookies.get(VISITOR_COOKIE)?.value ?? "";
  return { thread: token ? await threadForVisitor(token) : null, userId: null };
}

/**
 * GET /api/support?after=<id>&open=1
 * Messages de la conversation du client (connecté ou visiteur). `open=1` :
 * le chat est ouvert à l'écran → messages marqués lus.
 */
export async function GET(req: NextRequest) {
  const { thread, userId } = await currentThread(req);
  const user = userId ? await getCurrentUser() : null;
  const hours = { online: supportOnline(), ...supportHours() };
  if (!thread) {
    return NextResponse.json({ thread: null, messages: [], unread: 0, loggedIn: Boolean(user), name: user?.name ?? "", hours });
  }
  const after = Number(req.nextUrl.searchParams.get("after")) || 0;
  const open = req.nextUrl.searchParams.get("open") === "1";
  const messages = await messagesOf(thread.id, after);
  if (open && thread.unread_client > 0) await markReadByClient(thread.id);
  return NextResponse.json({
    thread: { id: thread.id, status: thread.status, name: thread.name },
    messages,
    unread: open ? 0 : thread.unread_client,
    loggedIn: Boolean(user),
    name: user?.name ?? thread.name,
    hours,
  });
}

/**
 * POST /api/support  { body, name?, email?, website? }
 * Envoie un message ; crée la conversation au premier message.
 */
export async function POST(req: NextRequest) {
  const data = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  // Piège à robots : champ invisible rempli = requête ignorée.
  if (String(data.website ?? "")) return NextResponse.json({ ok: true });

  const body = cleanBody(data.body);
  if (!body) return NextResponse.json({ error: "Écrivez un message." }, { status: 400 });

  const user = await getCurrentUser();
  let { thread } = await currentThread(req);
  let setCookie: string | null = null;

  if (!thread) {
    const ip = await clientIp();
    if (await tooManyNewThreads(ip)) {
      return NextResponse.json({ error: "Trop de conversations ouvertes récemment. Réessayez plus tard." }, { status: 429 });
    }
    if (user) {
      thread = await createThread({ userId: user.id, visitorToken: null, name: user.name, email: user.email, ip });
    } else {
      const name = String(data.name ?? "").trim().slice(0, 80);
      const email = String(data.email ?? "").trim().toLowerCase().slice(0, 190);
      if (name.length < 2) return NextResponse.json({ error: "Indiquez votre nom." }, { status: 400 });
      if (!isEmail(email)) return NextResponse.json({ error: "Adresse e-mail invalide." }, { status: 400 });
      const token = newVisitorToken();
      thread = await createThread({ userId: null, visitorToken: token, name, email, ip });
      setCookie = token;
    }
  } else if (await tooManyMessages(thread.id)) {
    return NextResponse.json({ error: "Vous envoyez beaucoup de messages : patientez un instant." }, { status: 429 });
  }

  const message = await addClientMessage(thread, body);
  const res = NextResponse.json({ ok: true, message, thread: { id: thread.id, status: "open", name: thread.name } });
  if (setCookie) {
    res.cookies.set(VISITOR_COOKIE, setCookie, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return res;
}
