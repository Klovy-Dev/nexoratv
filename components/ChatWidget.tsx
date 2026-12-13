"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Msg {
  id: number;
  sender: "client" | "admin";
  body: string;
  created_at: string;
}

interface State {
  thread: { id: number; status: string; name: string } | null;
  loggedIn: boolean;
  name: string;
  unread: number;
  hours?: { online: boolean; open: number; close: number };
}

const TOPICS = [
  "Je n'arrive pas à installer l'application",
  "Quelle offre me conseillez-vous ?",
  "J'ai un problème de connexion / coupures",
  "Question sur mon paiement",
];

function time(iso: string): string {
  return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Bulle de chat de support (pages publiques). Interroge /api/support
 * toutes les 4 s quand le chat est ouvert, toutes les 45 s sinon (badge
 * de réponses non lues) — seulement si une conversation existe.
 */
export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ thread: null, loggedIn: false, name: "", unread: 0 });
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const lastId = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const loaded = useRef(false);

  const load = useCallback(async (isOpen: boolean) => {
    try {
      const res = await fetch(`/api/support?after=${lastId.current}${isOpen ? "&open=1" : ""}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setState({ thread: data.thread, loggedIn: data.loggedIn, name: data.name, unread: data.unread, hours: data.hours });
      if (data.messages?.length) {
        lastId.current = data.messages[data.messages.length - 1].id;
        setMessages((m) => [...m, ...data.messages.filter((x: Msg) => !m.some((y) => y.id === x.id))]);
      }
      loaded.current = true;
    } catch {
      /* réseau indisponible : on réessaiera */
    }
  }, []);

  // Premier chargement ; ?chat=1 (lien des e-mails de réponse) ouvre le chat.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("chat") === "1") setOpen(true);
    load(false);
  }, [load]);

  // Rafraîchissement régulier.
  useEffect(() => {
    if (!open && !state.thread) return;
    const tick = () => {
      if (document.visibilityState === "visible") load(open);
    };
    if (open) tick();
    const t = setInterval(tick, open ? 4000 : 45000);
    return () => clearInterval(t);
  }, [open, state.thread, load]);

  useEffect(() => {
    if (open) listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body, name, email, website: (document.getElementById("chat-hp") as HTMLInputElement)?.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Envoi impossible, réessayez.");
      } else if (data.message) {
        setText("");
        lastId.current = Math.max(lastId.current, data.message.id);
        setMessages((m) => [...m, data.message]);
        setState((s) => ({ ...s, thread: data.thread }));
      }
    } catch {
      setError("Connexion perdue, réessayez.");
    } finally {
      setSending(false);
    }
  };

  const needsIdentity = !state.loggedIn && !state.thread;

  return (
    <div className={`chat${open ? " is-open" : ""}`}>
      {open && (
        <div className="chat-panel" role="dialog" aria-label="Chat avec le support NexoraTV">
          <header className="chat-head">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" width={34} height={34} />
            <div>
              <strong>Support NexoraTV</strong>
              <small className={state.hours && !state.hours.online ? "is-off" : ""}>
                <i aria-hidden="true" />
                {!state.hours || state.hours.online
                  ? "En ligne · réponse en général rapide"
                  : `Hors ligne · retour à ${state.hours.open} h (heure de Paris)`}
              </small>
            </div>
            <button type="button" className="chat-x" aria-label="Fermer le chat" onClick={() => setOpen(false)}>
              ×
            </button>
          </header>

          <div className="chat-list" ref={listRef}>
            <div className="chat-msg is-admin">
              <p>
                Bonjour{state.name ? ` ${state.name.split(" ")[0]}` : ""} 👋 Comment pouvons-nous vous aider ?
              </p>
            </div>
            {messages.length === 0 && (
              <div className="chat-topics">
                {TOPICS.map((t) => (
                  <button key={t} type="button" onClick={() => setText(t)}>
                    {t}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`chat-msg ${m.sender === "admin" ? "is-admin" : "is-client"}`}>
                <p>{m.body}</p>
                <time>{time(m.created_at)}</time>
              </div>
            ))}
            {state.thread?.status === "closed" && (
              <p className="chat-closed">Conversation terminée. Écrivez pour la rouvrir.</p>
            )}
          </div>

          <form className="chat-form" onSubmit={send}>
            <input id="chat-hp" className="chat-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            {needsIdentity && (
              <div className="chat-ident">
                <input className="input" placeholder="Votre nom" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
                <input className="input" type="email" placeholder="Votre e-mail" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={190} required />
              </div>
            )}
            {error && <p className="chat-error">{error}</p>}
            <div className="chat-input">
              <textarea
                className="input"
                rows={1}
                placeholder="Écrivez votre message…"
                value={text}
                maxLength={2000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button type="submit" className="chat-send" disabled={sending || !text.trim()} aria-label="Envoyer">
                ➤
              </button>
            </div>
            {needsIdentity && (
              <small className="chat-legal">Votre e-mail sert uniquement à vous répondre.</small>
            )}
          </form>
        </div>
      )}

      <button
        type="button"
        className="chat-bubble"
        aria-label={open ? "Fermer le chat" : "Ouvrir le chat avec le support"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? "×" : "💬"}
        {!open && state.unread > 0 && <span className="chat-badge">{state.unread}</span>}
      </button>
    </div>
  );
}
