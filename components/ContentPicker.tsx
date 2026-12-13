"use client";

import { useState } from "react";
import {
  CONTENT_KINDS,
  CONTENT_LANGS,
  type ContentKind,
  type ContentLang,
  type ContentPrefs,
} from "@/lib/content-prefs";

const EMPTY: ContentPrefs = { live: [], movies: [], series: [] };

/**
 * Menu « langues des chaînes / films / séries » de la page de commande.
 * Envoie content_live, content_movies, content_series (listes séparées par
 * des virgules ; vide = tout le catalogue).
 */
export default function ContentPicker({
  available,
}: {
  /** pays / langues ayant des bouquets, par type de contenu (lib/bouquet-select.ts) */
  available: Record<ContentKind, ContentLang[]>;
}) {
  const [same, setSame] = useState(true);
  const [prefs, setPrefs] = useState<ContentPrefs>(EMPTY);

  const toggle = (kinds: ContentKind[], lang: ContentLang | "all") => {
    setPrefs((p) => {
      const next = { ...p };
      for (const k of kinds) {
        if (lang === "all") next[k] = [];
        else next[k] = p[k].includes(lang) ? p[k].filter((l) => l !== lang) : [...p[k], lang];
      }
      return next;
    });
  };

  const setMode = (v: boolean) => {
    setSame(v);
    // Retour au choix commun : on reprend celui des chaînes TV partout.
    if (v) setPrefs((p) => ({ live: p.live, movies: p.live, series: p.live }));
  };

  const rows: { kinds: ContentKind[]; title: string; icon: string }[] = same
    ? [{ kinds: ["live", "movies", "series"], title: "Chaînes TV, films et séries", icon: "✨" }]
    : CONTENT_KINDS.map((k) => ({ kinds: [k.id], title: k.label, icon: k.icon }));

  return (
    <div className="cp">
      <input type="hidden" name="content_live" value={prefs.live.join(",")} />
      <input type="hidden" name="content_movies" value={prefs.movies.join(",")} />
      <input type="hidden" name="content_series" value={prefs.series.join(",")} />

      <div className="cp-head">
        <div>
          <strong>Vos langues</strong>
          <small>Gardez tout le catalogue, ou choisissez les langues qui vous intéressent.</small>
        </div>
        <div className="cp-mode" role="group" aria-label="Mode de choix">
          <button type="button" aria-pressed={same} onClick={() => setMode(true)}>
            Même choix partout
          </button>
          <button type="button" aria-pressed={!same} onClick={() => setMode(false)}>
            Détaillé
          </button>
        </div>
      </div>

      {rows.map((row) => {
        const current = prefs[row.kinds[0]];
        const offered = new Set(row.kinds.flatMap((k) => available[k]));
        const langs = CONTENT_LANGS.filter((l) => offered.has(l.id));
        return (
          <div className="cp-row" key={row.title}>
            <span className="cp-row-title">
              <span aria-hidden="true">{row.icon}</span> {row.title}
            </span>
            <div className="cp-chips">
              <button
                type="button"
                className={`cp-chip is-all${current.length === 0 ? " is-on" : ""}`}
                aria-pressed={current.length === 0}
                onClick={() => toggle(row.kinds, "all")}
              >
                🌐 Tout le catalogue
              </button>
              {langs.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  title={l.hint}
                  className={`cp-chip${current.includes(l.id) ? " is-on" : ""}`}
                  aria-pressed={current.includes(l.id)}
                  onClick={() => toggle(row.kinds, l.id)}
                >
                  <span aria-hidden="true">{l.flag}</span> {l.label}
                </button>
              ))}
            </div>
          </div>
        );
      })}

      <p className="cp-note">
        Votre choix est appliqué automatiquement à votre ligne lors de
        l&apos;activation. Vous pourrez le faire modifier à tout moment via le
        support.
      </p>
    </div>
  );
}
