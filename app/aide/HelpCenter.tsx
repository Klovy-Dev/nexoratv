"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { FAQ } from "./faq";

/** Retire accents et majuscules pour une recherche tolérante. */
function norm(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Centre d'aide : recherche instantanée dans la FAQ, rubriques, contact. */
export default function HelpCenter() {
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<string | null>(null);

  const results = useMemo(() => {
    const words = norm(query).split(/\s+/).filter((w) => w.length > 1);
    return FAQ.map((t) => ({
      ...t,
      items: t.items.filter((it) => {
        if (topic && t.id !== topic && !words.length) return false;
        if (!words.length) return true;
        const hay = norm(`${it.q} ${it.a}`);
        return words.every((w) => hay.includes(w));
      }),
    })).filter((t) => t.items.length > 0 && (!topic || words.length > 0 || t.id === topic));
  }, [query, topic]);

  const count = results.reduce((n, t) => n + t.items.length, 0);

  return (
    <div className="hc">
      <div className="hc-search">
        <span aria-hidden="true">🔎</span>
        <input
          type="search"
          className="input"
          placeholder="Ex. : installer sur Fire TV, identifiants, prolonger, Bitcoin…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Rechercher dans l'aide"
          autoFocus
        />
      </div>

      <div className="hc-topics">
        <button type="button" className={!topic ? "is-on" : ""} onClick={() => setTopic(null)}>
          Tout
        </button>
        {FAQ.map((t) => (
          <button
            key={t.id}
            type="button"
            className={topic === t.id ? "is-on" : ""}
            onClick={() => setTopic(topic === t.id ? null : t.id)}
          >
            <span aria-hidden="true">{t.icon}</span> {t.title}
          </button>
        ))}
      </div>

      {count === 0 ? (
        <div className="hc-empty">
          <p>Aucune réponse ne correspond à « {query} ».</p>
          <Link href="/?chat=1" className="btn btn-primary">Poser la question au support</Link>
        </div>
      ) : (
        results.map((t) => (
          <section key={t.id} className="hc-section">
            <h2>
              <span aria-hidden="true">{t.icon}</span> {t.title}
            </h2>
            <div className="home-faq">
              {t.items.map((it) => (
                <details key={it.q} open={Boolean(query.trim()) && count <= 3}>
                  <summary>{it.q}</summary>
                  <p>
                    {it.a}
                    {it.link && (
                      <>
                        {" "}
                        <Link href={it.link.href} className="hc-link">{it.link.label} →</Link>
                      </>
                    )}
                  </p>
                </details>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
