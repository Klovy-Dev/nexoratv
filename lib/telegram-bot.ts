import "server-only";
import { randomBytes } from "node:crypto";
import { sql } from "@/lib/db";
import { listOffers, subscriptionsForUser } from "@/lib/data";
import { appOrigin } from "@/lib/mail";
import { formatDate, formatPrice } from "@/lib/validation";
import { rejectPendingOrder, retryPendingOrder } from "@/lib/order-fulfillment";
import {
  addAdminMessage,
  addClientMessage,
  cleanBody,
  createThread,
  setThreadStatus,
  threadById,
  unreadThreadsCount,
  type Thread,
} from "@/lib/support";
import {
  answerCallback,
  botUsername,
  escapeTelegram as e,
  isAdminChat,
  notifyAdminTelegram,
  sendTelegram,
  setButtons,
  type InlineKeyboard,
} from "@/lib/telegram";

/**
 * Logique du bot Telegram NexoraTV (webhook /api/telegram).
 *
 * Admin (TELEGRAM_ADMIN_CHAT_ID) : /stats, /commandes, /client <recherche>,
 * boutons des alertes (relancer / refuser une commande, terminer un chat),
 * réponses aux messages du chat de support.
 * Clients : /start (menu), /start <jeton> (liaison du compte), /offres,
 * /essai, /tuto, /compte, /delier, et tout autre message = support.
 */

interface TgUser { id: number; first_name?: string; last_name?: string; username?: string }
interface TgMessage {
  message_id: number;
  chat: { id: number; type: string };
  from?: TgUser;
  text?: string;
  reply_to_message?: { text?: string };
}
interface TgCallback { id: string; from: TgUser; data?: string; message?: TgMessage }
export interface TgUpdate { message?: TgMessage; callback_query?: TgCallback }

/* ------------------------------------------------------------------ */
/*  Statistiques (commande /stats et résumé du matin)                  */
/* ------------------------------------------------------------------ */

export async function statsText(title: string): Promise<string> {
  const [r] = (await sql`
    SELECT
      (SELECT COUNT(*)::int FROM users WHERE role <> 'admin' AND created_at > now() - interval '24 hours') AS signups,
      (SELECT COUNT(*)::int FROM iptv_orders WHERE paid_at > now() - interval '24 hours' AND price_cents > 0) AS paid,
      (SELECT COALESCE(SUM(price_cents), 0)::int FROM iptv_orders WHERE paid_at > now() - interval '24 hours' AND price_cents > 0) AS revenue,
      (SELECT COUNT(*)::int FROM iptv_orders WHERE price_cents = 0 AND created_at > now() - interval '24 hours' AND status = 'fulfilled') AS trials,
      (SELECT COUNT(DISTINCT visitor)::int FROM page_views WHERE created_at > now() - interval '24 hours') AS visitors,
      (SELECT COUNT(*)::int FROM iptv_orders WHERE status = 'pending') AS pending,
      (SELECT COUNT(*)::int FROM subscriptions WHERE status = 'active' AND is_trial = false
         AND expires_at BETWEEN CURRENT_DATE AND CURRENT_DATE + 7) AS expiring,
      (SELECT COUNT(*)::int FROM subscriptions WHERE status = 'active' AND is_trial = false
         AND (expires_at IS NULL OR expires_at >= CURRENT_DATE)) AS active
  `) as unknown as {
    signups: number; paid: number; revenue: number; trials: number; visitors: number;
    pending: number; expiring: number; active: number;
  }[];
  const unread = await unreadThreadsCount();
  return (
    `📊 <b>${e(title)}</b> (dernières 24 h)\n\n` +
    `💰 Chiffre d'affaires : <b>${formatPrice(r.revenue)}</b> (${r.paid} commande${r.paid > 1 ? "s" : ""})\n` +
    `🆕 Inscriptions : <b>${r.signups}</b>\n` +
    `🎁 Essais 24 h activés : <b>${r.trials}</b>\n` +
    `👀 Visiteurs uniques : <b>${r.visitors}</b>\n\n` +
    `📺 Abonnements actifs : <b>${r.active}</b>\n` +
    `⏳ Expirent sous 7 jours : <b>${r.expiring}</b>\n` +
    `${r.pending > 0 ? "⚠️" : "✅"} Commandes à traiter : <b>${r.pending}</b>\n` +
    `${unread > 0 ? "💬" : "✅"} Chats non lus : <b>${unread}</b>`
  );
}

/** Résumé quotidien envoyé à l'admin (appelé par le cron de 8 h). */
export async function sendDailySummary(): Promise<void> {
  const origin = await appOrigin();
  await notifyAdminTelegram(await statsText("Bonjour ! Résumé de la journée"), {
    buttons: [[{ text: "Ouvrir le tableau de bord", url: `${origin}/admin/dashboard` }]],
  });
}

/* ------------------------------------------------------------------ */
/*  Admin                                                              */
/* ------------------------------------------------------------------ */

const ADMIN_HELP =
  "🛠 <b>Commandes admin</b>\n" +
  "/stats — chiffres des dernières 24 h\n" +
  "/commandes — commandes à traiter\n" +
  "/client <i>e-mail ou nom</i> — fiche d'un client\n" +
  "/maintenance on | off — fermer / rouvrir le site\n\n" +
  "↩️ Répondez à une alerte du chat pour répondre au client (/fin pour terminer).";

async function adminPendingOrders(chatId: number): Promise<void> {
  const rows = (await sql`
    SELECT o.id, o.title, o.price_cents, o.status, o.payment_provider, o.admin_note, u.name, u.email
    FROM iptv_orders o JOIN users u ON u.id = o.user_id
    WHERE o.status = 'pending' OR (o.status = 'awaiting_payment' AND o.payment_provider = 'bitcoin')
    ORDER BY o.created_at DESC LIMIT 10
  `) as unknown as {
    id: number; title: string; price_cents: number; status: string; payment_provider: string;
    admin_note: string; name: string; email: string;
  }[];
  if (rows.length === 0) {
    await sendTelegram(chatId, "✅ Aucune commande à traiter.");
    return;
  }
  for (const o of rows) {
    const pending = o.status === "pending";
    await sendTelegram(
      chatId,
      `${pending ? "⚠️ <b>Payée, activation à faire</b>" : "₿ <b>Bitcoin en attente de paiement</b>"} — #${o.id}\n` +
        `<b>${e(o.name)}</b> (${e(o.email)})\n${e(o.title)} — ${formatPrice(o.price_cents)}` +
        (o.admin_note ? `\n<i>${e(o.admin_note.slice(0, 300))}</i>` : ""),
      pending
        ? {
            buttons: [[
              { text: "🔁 Relancer l'activation", callback_data: `ord:retry:${o.id}` },
              { text: "❌ Refuser + rembourser", callback_data: `ord:reject:${o.id}` },
            ]],
          }
        : {},
    );
  }
}

async function adminClientLookup(chatId: number, query: string): Promise<void> {
  const q = query.trim();
  if (q.length < 3) {
    await sendTelegram(chatId, "Usage : /client <i>e-mail ou nom</i> (3 caractères minimum)");
    return;
  }
  const users = (await sql`
    SELECT id, name, email, created_at FROM users
    WHERE email ILIKE ${"%" + q + "%"} OR name ILIKE ${"%" + q + "%"}
    ORDER BY created_at DESC LIMIT 5
  `) as unknown as { id: number; name: string; email: string; created_at: string }[];
  if (users.length === 0) {
    await sendTelegram(chatId, `Aucun client trouvé pour « ${e(q)} ».`);
    return;
  }
  const origin = await appOrigin();
  for (const u of users) {
    const subs = await subscriptionsForUser(u.id);
    const lines = subs.length
      ? subs
          .map(
            (s) =>
              `• <b>${e(s.label)}</b> — ${s.expired ? "❌ expiré" : s.status === "active" ? "✅ actif" : "⏸ suspendu"}` +
              (s.expires_at ? ` jusqu'au ${formatDate(s.expires_at)}` : "") +
              (s.is_trial ? " (essai)" : "") +
              (s.username ? `\n   👤 <code>${e(s.username)}</code>${s.password ? `  🔑 <code>${e(s.password)}</code>` : ""}` : "") +
              (s.mac ? `\n   📦 MAC <code>${e(s.mac)}</code>` : ""),
          )
          .join("\n")
      : "Aucun abonnement.";
    await sendTelegram(
      chatId,
      `👤 <b>${e(u.name)}</b> — ${e(u.email)}\nInscrit le ${formatDate(u.created_at)}\n\n${lines}`,
      { buttons: [[{ text: "Fiche client", url: `${origin}/admin?user=${u.id}` }]] },
    );
  }
}

async function firstAdminId(): Promise<number> {
  const r = (await sql`SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`) as unknown as { id: number }[];
  return r[0]?.id ?? 0;
}

async function handleAdminMessage(msg: TgMessage): Promise<void> {
  const chatId = msg.chat.id;
  const text = (msg.text ?? "").trim();

  // Réponse à une alerte du chat de support.
  const ref = /#chat(\d+)/.exec(msg.reply_to_message?.text ?? "");
  if (ref) {
    const thread = await threadById(Number(ref[1]));
    if (!thread) {
      await sendTelegram(chatId, "⚠️ Conversation introuvable.", { replyTo: msg.message_id });
      return;
    }
    if (/^\/fin\b/i.test(text)) {
      await setThreadStatus(thread.id, "closed");
      await sendTelegram(chatId, `✅ Conversation avec <b>${e(thread.name || "le visiteur")}</b> terminée.`, { replyTo: msg.message_id });
      return;
    }
    const body = cleanBody(text);
    if (!body) {
      await sendTelegram(chatId, "⚠️ Seuls les messages texte peuvent être envoyés.", { replyTo: msg.message_id });
      return;
    }
    await addAdminMessage(thread, body, await firstAdminId());
    await sendTelegram(chatId, `✅ Envoyé à <b>${e(thread.name || "le visiteur")}</b>.`, { replyTo: msg.message_id });
    return;
  }

  const [cmd, ...rest] = text.split(/\s+/);
  switch (cmd?.toLowerCase().replace(/@\w+$/, "")) {
    case "/stats":
      await sendTelegram(chatId, await statsText("Statistiques"));
      return;
    case "/commandes":
      await adminPendingOrders(chatId);
      return;
    case "/client":
      await adminClientLookup(chatId, rest.join(" "));
      return;
    case "/maintenance": {
      const arg = (rest[0] ?? "").toLowerCase();
      if (arg === "on" || arg === "off") {
        await sql`
          INSERT INTO app_meta (key, value) VALUES ('maintenance', ${arg})
          ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
        `;
        await sendTelegram(
          chatId,
          arg === "on"
            ? "🚧 <b>Maintenance activée</b> : le site affiche la page de maintenance aux visiteurs (en moins de 20 s). Vous gardez l'accès en tant qu'admin.\n/maintenance off pour rouvrir."
            : "✅ <b>Site rouvert</b> : la maintenance est désactivée (en moins de 20 s).",
        );
      } else {
        const r = (await sql`SELECT value FROM app_meta WHERE key = 'maintenance'`) as unknown as { value: string }[];
        await sendTelegram(
          chatId,
          `État : ${r[0]?.value === "on" ? "🚧 en maintenance" : "✅ ouvert"}${process.env.MAINTENANCE_MODE === "true" ? "\n⚠️ MAINTENANCE_MODE est aussi activé sur Vercel." : ""}\n\nUsage : /maintenance on | off`,
        );
      }
      return;
    }
    case "/start": {
      // Liaison du compte (bouton « Relier mon Telegram » du profil) : même traitement que pour un client.
      if ((rest[0] ?? "").startsWith("link_")) {
        await handleClientMessage(msg);
        return;
      }
      await sendTelegram(
        chatId,
        `👋 Bienvenue sur <b>NexoraTV</b> ! Ce chat est le chat <b>admin</b> : vous avez les commandes admin et les commandes client.\n\n${ADMIN_HELP}\n\n👥 <b>Commandes client</b>\n${CLIENT_HELP}`,
        { buttons: await mainMenu() },
      );
      return;
    }
    // Commandes client utilisables aussi depuis le chat admin.
    case "/offres":
    case "/essai":
    case "/tuto":
    case "/compte":
    case "/delier":
      await handleClientMessage(msg);
      return;
    default:
      await sendTelegram(chatId, `${ADMIN_HELP}\n\n👥 Commandes client : /offres /essai /tuto /compte /delier`);
  }
}

async function handleAdminCallback(cb: TgCallback): Promise<void> {
  const [scope, action, idRaw] = (cb.data ?? "").split(":");
  const id = Number(idRaw) || 0;
  const chatId = cb.message?.chat.id;
  const messageId = cb.message?.message_id;

  if (scope === "ord" && action === "retry") {
    await answerCallback(cb.id, "Activation en cours…");
    const r = await retryPendingOrder(id);
    const msg =
      r === "fulfilled" ? `✅ Commande #${id} activée, le client a reçu ses accès.`
      : r === "pending" ? `⚠️ Commande #${id} : l'activation a encore échoué (voir la nouvelle alerte).`
      : `ℹ️ Commande #${id} ${r}.`;
    if (chatId) await sendTelegram(chatId, msg, { replyTo: messageId });
    if (chatId && messageId && r !== "pending") await setButtons(chatId, messageId, []);
    return;
  }
  if (scope === "ord" && action === "reject") {
    // Confirmation en deux temps : un remboursement ne s'annule pas.
    await answerCallback(cb.id, "Confirmez le refus");
    if (chatId && messageId) {
      await setButtons(chatId, messageId, [[
        { text: "⚠️ Oui, refuser et rembourser", callback_data: `ord:rejectok:${id}` },
        { text: "Annuler", callback_data: `ord:keep:${id}` },
      ]]);
    }
    return;
  }
  if (scope === "ord" && action === "rejectok") {
    const done = await rejectPendingOrder(id, "Commande refusée par l'équipe NexoraTV.");
    await answerCallback(cb.id, done ? "Commande refusée" : "Déjà traitée");
    if (chatId) {
      await sendTelegram(
        chatId,
        done ? `❌ Commande #${id} refusée : client remboursé (carte / PayPal) et prévenu par e-mail.` : `ℹ️ Commande #${id} déjà traitée.`,
        { replyTo: messageId },
      );
    }
    if (chatId && messageId) await setButtons(chatId, messageId, []);
    return;
  }
  if (scope === "ord" && action === "keep") {
    await answerCallback(cb.id, "Annulé");
    if (chatId && messageId) {
      await setButtons(chatId, messageId, [[
        { text: "🔁 Relancer l'activation", callback_data: `ord:retry:${id}` },
        { text: "❌ Refuser + rembourser", callback_data: `ord:reject:${id}` },
      ]]);
    }
    return;
  }
  if (scope === "chat" && action === "close") {
    await setThreadStatus(id, "closed");
    await answerCallback(cb.id, "Conversation terminée");
    if (chatId && messageId) await setButtons(chatId, messageId, []);
    return;
  }
  await answerCallback(cb.id, "Action inconnue");
}

/* ------------------------------------------------------------------ */
/*  Clients                                                            */
/* ------------------------------------------------------------------ */

async function mainMenu(): Promise<InlineKeyboard> {
  const o = await appOrigin();
  return [
    [{ text: "📺 Voir les offres", url: `${o}/commander` }, { text: "🎁 Essai 24 h", url: `${o}/commander` }],
    [{ text: "📲 Installer", url: `${o}/tuto` }, { text: "👤 Mon espace", url: `${o}/profil` }],
    [{ text: "💬 Écrire au support", callback_data: "help:support" }],
  ];
}

const CLIENT_HELP =
  "Je suis le bot NexoraTV 🤖\n\n" +
  "/offres — nos formules et leurs prix\n" +
  "/essai — tester gratuitement 24 h\n" +
  "/tuto — installer NexoraTV sur votre appareil\n" +
  "/compte — relier ou gérer votre compte\n\n" +
  "💬 Pour contacter le support, écrivez simplement votre message ici.";

async function linkedUser(chatId: number): Promise<{ id: number; name: string; email: string } | null> {
  const r = (await sql`
    SELECT id, name, email FROM users WHERE telegram_chat_id = ${String(chatId)} LIMIT 1
  `) as unknown as { id: number; name: string; email: string }[];
  return r[0] ?? null;
}

/** Jeton à usage unique pour relier un compte (lien t.me/<bot>?start=<jeton>). */
export async function telegramLinkUrl(userId: number): Promise<string> {
  const token = randomBytes(16).toString("hex");
  await sql`UPDATE users SET telegram_link_token = ${token} WHERE id = ${userId}`;
  return `https://t.me/${botUsername()}?start=link_${token}`;
}

export async function unlinkTelegram(userId: number): Promise<void> {
  await sql`UPDATE users SET telegram_chat_id = NULL, telegram_link_token = NULL, telegram_linked_at = NULL WHERE id = ${userId}`;
}

async function linkAccount(msg: TgMessage, token: string): Promise<void> {
  const chatId = String(msg.chat.id);
  const rows = (await sql`
    SELECT id, name FROM users WHERE telegram_link_token = ${token} LIMIT 1
  `) as unknown as { id: number; name: string }[];
  if (!rows[0]) {
    await sendTelegram(chatId, "⚠️ Ce lien a expiré. Recommencez depuis votre espace client (Paramètres du compte → Telegram).");
    return;
  }
  // Un compte Telegram ne peut être relié qu'à un seul compte NexoraTV.
  await sql`UPDATE users SET telegram_chat_id = NULL WHERE telegram_chat_id = ${chatId} AND id <> ${rows[0].id}`;
  await sql`
    UPDATE users SET telegram_chat_id = ${chatId}, telegram_link_token = NULL, telegram_linked_at = now()
    WHERE id = ${rows[0].id}
  `;
  await sendTelegram(
    chatId,
    `✅ <b>Compte relié !</b> Bonjour ${e(rows[0].name.split(" ")[0])} 👋\n\n` +
      "Vous recevrez ici :\n• la confirmation de vos commandes\n• un rappel avant la fin de votre abonnement\n" +
      "• nos promotions (si vous y êtes inscrit)\n\nEt vous pouvez écrire au support directement ici.",
    { buttons: await mainMenu() },
  );
}

async function offersText(): Promise<string> {
  const offers = (await listOffers(true)).filter((o) => o.price_cents > 0);
  const lines = offers.map(
    (o) => `• <b>${e(o.title)}</b> — ${formatPrice(o.price_cents)}${o.duration_label ? ` / ${e(o.duration_label)}` : ""}` +
      (o.included_screens > 1 ? ` · ${o.included_screens} écrans` : "") + (o.badge ? ` ⭐ ${e(o.badge)}` : ""),
  );
  return `📺 <b>Nos offres</b>\n\n${lines.join("\n")}\n\nToutes les chaînes, films et séries · activation automatique.`;
}

/** Message d'un client au bot → chat de support (conversation liée à Telegram). */
async function clientSupportMessage(msg: TgMessage, body: string): Promise<void> {
  const chatId = String(msg.chat.id);
  const user = await linkedUser(msg.chat.id);
  let thread: Thread | null;
  if (user) {
    const r = (await sql`
      SELECT * FROM support_threads WHERE user_id = ${user.id} ORDER BY last_message_at DESC LIMIT 1
    `) as unknown as Thread[];
    thread = r[0] ?? (await createThread({ userId: user.id, visitorToken: null, name: user.name, email: user.email, ip: "telegram" }));
  } else {
    const token = `tg-${chatId}`;
    const r = (await sql`SELECT * FROM support_threads WHERE visitor_token = ${token} LIMIT 1`) as unknown as Thread[];
    const name = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ") || msg.from?.username || "Telegram";
    thread = r[0] ?? (await createThread({ userId: null, visitorToken: token, name: `${name} (Telegram)`, email: "", ip: "telegram" }));
  }
  await sql`UPDATE support_threads SET telegram_chat_id = ${chatId} WHERE id = ${thread.id}`;
  await addClientMessage({ ...thread, telegram_chat_id: chatId } as Thread, body);
  await sendTelegram(chatId, "✅ Message transmis à l'équipe NexoraTV. Nous vous répondons ici dès que possible.");
}

async function handleClientMessage(msg: TgMessage): Promise<void> {
  const chatId = msg.chat.id;
  const text = (msg.text ?? "").trim();
  if (msg.chat.type !== "private") return;

  const start = /^\/start(?:\s+(\S+))?/.exec(text);
  if (start) {
    const param = start[1] ?? "";
    if (param.startsWith("link_")) {
      await linkAccount(msg, param.slice(5));
      return;
    }
    await sendTelegram(
      chatId,
      `👋 Bienvenue sur <b>NexoraTV</b> !\n\nToute la TV, les films et les séries sur tous vos écrans.\n\n${CLIENT_HELP}`,
      { buttons: await mainMenu() },
    );
    return;
  }

  const o = await appOrigin();
  switch (text.split(/\s+/)[0]?.toLowerCase().replace(/@\w+$/, "")) {
    case "/offres":
      await sendTelegram(chatId, await offersText(), { buttons: [[{ text: "Choisir mon offre", url: `${o}/commander` }]] });
      return;
    case "/essai":
      await sendTelegram(
        chatId,
        "🎁 <b>Essai gratuit 24 h</b>\n\nCréez votre compte, confirmez votre e-mail et activez l'essai : vos accès arrivent tout de suite. Une seule fois par personne.",
        { buttons: [[{ text: "Activer mon essai", url: `${o}/commander` }]] },
      );
      return;
    case "/tuto":
      await sendTelegram(chatId, "📲 Choisissez votre appareil, on vous guide pas à pas :", {
        buttons: [[{ text: "Guide d'installation", url: `${o}/tuto` }]],
      });
      return;
    case "/compte": {
      const user = await linkedUser(chatId);
      await sendTelegram(
        chatId,
        user
          ? `👤 Ce Telegram est relié au compte <b>${e(user.email)}</b>.\n/delier pour le détacher.`
          : "Votre Telegram n'est relié à aucun compte. Reliez-le depuis votre espace client (Paramètres du compte → Telegram) pour recevoir vos rappels et confirmations ici.",
        { buttons: [[{ text: "Mon espace", url: `${o}/profil?onglet=compte` }]] },
      );
      return;
    }
    case "/delier": {
      const user = await linkedUser(chatId);
      if (user) await unlinkTelegram(user.id);
      await sendTelegram(chatId, user ? "✅ Compte détaché. Vous ne recevrez plus de notifications ici." : "Aucun compte relié.");
      return;
    }
    case "/aide":
    case "/help":
      await sendTelegram(chatId, CLIENT_HELP, { buttons: await mainMenu() });
      return;
  }

  if (text.startsWith("/")) {
    await sendTelegram(chatId, CLIENT_HELP);
    return;
  }
  const body = cleanBody(text);
  if (!body) {
    await sendTelegram(chatId, "Envoyez-nous votre question en texte, nous vous répondons ici 🙂");
    return;
  }
  await clientSupportMessage(msg, body);
}

async function handleClientCallback(cb: TgCallback): Promise<void> {
  if (cb.data === "help:support" && cb.message) {
    await answerCallback(cb.id, "Écrivez votre message");
    await sendTelegram(cb.message.chat.id, "💬 Écrivez votre question ici, un membre de l'équipe vous répondra dans cette conversation.");
    return;
  }
  await answerCallback(cb.id, "");
}

/* ------------------------------------------------------------------ */
/*  Point d'entrée                                                     */
/* ------------------------------------------------------------------ */

export async function handleTelegramUpdate(update: TgUpdate): Promise<void> {
  if (update.callback_query) {
    const cb = update.callback_query;
    if (isAdminChat(cb.message?.chat.id) && (cb.data ?? "").match(/^(ord|chat):/)) await handleAdminCallback(cb);
    else await handleClientCallback(cb);
    return;
  }
  const msg = update.message;
  if (!msg) return;
  if (isAdminChat(msg.chat.id)) await handleAdminMessage(msg);
  else await handleClientMessage(msg);
}
