"use client";

import { useEffect, useState } from "react";

const KIND_FR: Record<string, string> = { live: "📺 Chaîne", movie: "🎬 Film", series: "🍿 Série" };

/** Recherche instantanée dans le catalogue (chaînes, films, séries). */
export default function CatalogSearch() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ kind: string; name: string; category: string }[] | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/catalogue?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        setResults((await res.json()).results ?? []);
      } catch {
        /* requête annulée */
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  return (
    <div className="cat-search">
      <div className="hc-search">
        <span aria-hidden="true">🔎</span>
        <input
          type="search"
          className="input"
          placeholder="Une chaîne, un film, une série… (ex. : beIN, Netflix, Canal)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Rechercher dans le catalogue"
        />
      </div>
      {results && (
        <div className="cat-results">
          {results.length === 0 ? (
            <p className="muted">Aucun résultat pour « {q} ».</p>
          ) : (
            <ul>
              {results.map((r, i) => (
                <li key={i}>
                  <span className="cat-kind">{KIND_FR[r.kind] ?? r.kind}</span>
                  <strong>{r.name}</strong>
                  {r.category && <small>{r.category}</small>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
