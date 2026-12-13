"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface Msg {
  id: number;
  sender: "client" | "admin";
  body: string;
  created_at: string;
}

const QUICK = [
  "Bonjour ! Merci pour votre message, je regarde ça tout de suite.",
  "Vous trouverez le guide d'installation pas à pas ici : https://nexoratv.fr/tuto",
  "Pouvez-vous me dire sur quel appareil et avec quelle application vous regardez ?",
  "C'est réglé de notre côté, pouvez-vous réessayer ?",
];

function stamp(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Conversation ouverte dans /admin/support : lecture en direct + réponse. */
export default function ThreadPanel({
  threadId,
  initialStatus,
}: {
  threadId: number;
  initialStatus: "open" | "closed";
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [status, setStatus] = useState(initialStatus);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const lastId = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/support?id=${threadId}&after=${lastId.current}`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const data = await res.json();
    setStatus(data.thread.status);
    if (data.messages.length) {
      lastId.current = data.messages[data.messages.length - 1].id;
      setMessages((m) => [...m, ...data.messages.filter((x: Msg) => !m.some((y) => y.id === x.id))]);
    }
  }, [threadId]);

  useEffect(() => {
    load().then(() => router.refresh()); // met à jour les compteurs « non lus »
    const t = setInterval(() => document.visibilityState === "visible" && load(), 4000);
    return () => clearInterval(t);
  }, [load, router]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const post = async (payload: Record<string, unknown>) => {
    setSending(true);
    setError("");
    const res = await fetch("/api/admin/support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: threadId, ...payload }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    setSending(false);
    if (!res?.ok) {
      setError(data?.error || "Action impossible, réessayez.");
      return null;
    }
    return data;
  };

  const reply = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    const data = await post({ body });
    if (data?.message) {
      setText("");
      lastId.current = Math.max(lastId.current, data.message.id);
      setMessages((m) => [...m, data.message]);
      router.refresh();
    }
  };

  const toggleStatus = async () => {
    const next = status === "open" ? "closed" : "open";
    if (await post({ status: next })) {
      setStatus(next);
      router.refresh();
    }
  };

  return (
    <div className="sp-thread">
      <div className="sp-thread-bar">
        <span className={`badge ${status === "open" ? "badge-active" : "badge-expired"}`}>
          {status === "open" ? "Ouverte" : "Terminée"}
        </span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={toggleStatus} disabled={sending}>
          {status === "open" ? "Marquer comme terminée" : "Rouvrir"}
        </button>
      </div>

      <div className="sp-list" ref={listRef}>
        {messages.map((m) => (
          <div key={m.id} className={`chat-msg ${m.sender === "admin" ? "is-client" : "is-admin"}`}>
            <p>{m.body}</p>
            <time>
              {m.sender === "admin" ? "Vous · " : ""}
              {stamp(m.created_at)}
            </time>
          </div>
        ))}
      </div>

      <div className="sp-quick">
        {QUICK.map((q) => (
          <button key={q} type="button" onClick={() => setText(q)}>
            {q.length > 46 ? `${q.slice(0, 44)}…` : q}
          </button>
        ))}
      </div>

      <form className="chat-input sp-input" onSubmit={reply}>
        <textarea
          className="input"
          rows={2}
          placeholder="Votre réponse… (Entrée pour envoyer, Maj + Entrée pour aller à la ligne)"
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              reply();
            }
          }}
        />
        <button type="submit" className="chat-send" disabled={sending || !text.trim()} aria-label="Envoyer">
          ➤
        </button>
      </form>
      {error && <p className="chat-error">{error}</p>}
      <p className="hint" style={{ marginTop: 6 }}>
        Si le client n&apos;est plus sur le site, il reçoit votre réponse par e-mail.
      </p>
    </div>
  );
}
