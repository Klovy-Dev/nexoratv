"use client";

import { useMemo, useRef, useState } from "react";
import type { BouquetKind, PackageBouquets } from "@/lib/goldenott";

const KINDS: { id: BouquetKind; label: string; icon: string }[] = [
  { id: "live", label: "Chaînes TV", icon: "📺" },
  { id: "vod", label: "Films", icon: "🎬" },
  { id: "series", label: "Séries", icon: "🍿" },
];

type Order = Record<BouquetKind, number[]>; // sous-bouquets cochés, dans l'ordre choisi

/**
 * Choix des bouquets à la commande : chaque bouquet du forfait est affiché
 * (rangé sous le titre de son groupe), le client coche ceux qu'il veut puis
 * les range un par un dans l'ordre souhaité.
 * Envoie content_bouquets = JSON des ID de bouquets, dans l'ordre.
 */
export default function ContentPicker({
  catalog,
  initialIds,
}: {
  catalog: PackageBouquets;
  /** sélection de départ, dans l'ordre (modification d'un abonnement existant) */
  initialIds?: number[] | null;
}) {
  const kinds = KINDS.filter((k) => catalog[k.id].length > 0);
  const [tab, setTab] = useState<BouquetKind>(kinds[0]?.id ?? "live");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());

  const all = (kind: BouquetKind) => catalog[kind].flatMap((g) => g.childs.map((c) => c.id));
  const nonAdult = (kind: BouquetKind) =>
    catalog[kind].flatMap((g) => g.childs.filter((c) => !c.adult && !g.adult).map((c) => c.id));

  // Par défaut : tout coché sauf les bouquets adultes, dans l'ordre du forfait.
  // Avec une sélection existante : celle-ci, dans son ordre.
  const [order, setOrder] = useState<Order>(() => {
    if (initialIds && initialIds.length > 0) {
      const pick = (kind: BouquetKind) => {
        const inKind = new Set(all(kind));
        return initialIds.filter((id) => inKind.has(id));
      };
      return { live: pick("live"), vod: pick("vod"), series: pick("series") };
    }
    return { live: nonAdult("live"), vod: nonAdult("vod"), series: nonAdult("series") };
  });

  // Nom et groupe de chaque bouquet (pour la colonne « Ordre »).
  const info = useMemo(() => {
    const m = new Map<number, { name: string; group: string; adult: boolean }>();
    for (const k of KINDS) {
      for (const g of catalog[k.id]) {
        for (const c of g.childs) m.set(c.id, { name: c.name, group: g.name, adult: c.adult || g.adult });
      }
    }
    return m;
  }, [catalog]);

  const ids = useMemo(() => [...new Set(KINDS.flatMap((k) => order[k.id]))], [order]);
  const selected = new Set(order[tab]);

  const toggle = (id: number) =>
    setOrder((o) => ({
      ...o,
      [tab]: o[tab].includes(id) ? o[tab].filter((x) => x !== id) : [...o[tab], id],
    }));

  const toggleGroup = (childIds: number[]) =>
    setOrder((o) => {
      const cur = new Set(o[tab]);
      const allOn = childIds.every((id) => cur.has(id));
      return {
        ...o,
        [tab]: allOn ? o[tab].filter((x) => !childIds.includes(x)) : [...o[tab], ...childIds.filter((id) => !cur.has(id))],
      };
    });

  const setAll = (on: boolean) => setOrder((o) => ({ ...o, [tab]: on ? all(tab) : [] }));

  const move = (from: number, to: number) =>
    setOrder((o) => {
      const list = [...o[tab]];
      if (to < 0 || to >= list.length || from === to) return o;
      const [x] = list.splice(from, 1);
      list.splice(to, 0, x);
      return { ...o, [tab]: list };
    });

  const drag = useRef<number | null>(null);

  const q = query.trim().toLowerCase();
  const groups = catalog[tab]
    .map((g) => ({
      ...g,
      shown: g.childs.filter(
        (c) => !q || c.name.toLowerCase().includes(q) || g.name.toLowerCase().includes(q),
      ),
    }))
    .filter((g) => g.shown.length > 0);
  const totalIn = (k: BouquetKind) => catalog[k].reduce((n, g) => n + g.childs.length, 0);

  return (
    <div className="bp">
      <input type="hidden" name="content_bouquets" value={JSON.stringify(ids)} />
      {/* Bloque l'envoi du formulaire si rien n'est coché. */}
      <input
        className="bp-guard"
        tabIndex={-1}
        aria-hidden="true"
        required
        value={ids.length > 0 ? "ok" : ""}
        onChange={() => {}}
        onInvalid={(e) => e.currentTarget.setCustomValidity("Cochez au moins un bouquet.")}
        onInput={(e) => e.currentTarget.setCustomValidity("")}
      />

      <div className="bp-head">
        <strong>Vos bouquets</strong>
        <small>
          Cochez les bouquets que vous voulez, puis rangez-les dans l&apos;ordre
          où ils apparaîtront dans votre application.
        </small>
      </div>
      {ids.length === 0 && <p className="bp-warn">Cochez au moins un bouquet pour continuer.</p>}

      <div className="bp-tabs" role="tablist">
        {kinds.map((k) => (
          <button
            key={k.id}
            type="button"
            role="tab"
            aria-selected={tab === k.id}
            onClick={() => setTab(k.id)}
          >
            <span aria-hidden="true">{k.icon}</span> {k.label}
            <em>
              {order[k.id].length}/{totalIn(k.id)}
            </em>
          </button>
        ))}
      </div>

      <div className="bp-body">
        {/* Colonne 1 : tous les bouquets */}
        <div className="bp-all">
          <div className="bp-tools">
            <input
              type="search"
              className="input"
              placeholder="Rechercher un bouquet, un pays…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <span className="bp-tool-links">
              <button type="button" className="bp-link" onClick={() => setAll(true)}>
                Tout cocher
              </button>
              <button type="button" className="bp-link" onClick={() => setAll(false)}>
                Tout décocher
              </button>
            </span>
          </div>
          <div className="bp-list">
            {groups.map((g) => {
              const childIds = g.shown.map((c) => c.id);
              const onCount = childIds.filter((id) => selected.has(id)).length;
              const key = `${tab}:${g.id}`;
              // Fermé par défaut ; ouvert au clic sur le nom, ou pendant une recherche.
              const isOpen = open.has(key) || !!q;
              return (
                <div className={`bp-sec${isOpen ? " is-open" : ""}`} key={g.id}>
                  <div className="bp-sec-head">
                    <input
                      type="checkbox"
                      aria-label={`Tout le groupe ${g.name}`}
                      checked={onCount === childIds.length}
                      ref={(el) => {
                        if (el) el.indeterminate = onCount > 0 && onCount < childIds.length;
                      }}
                      onChange={() => toggleGroup(childIds)}
                    />
                    <button
                      type="button"
                      className="bp-sec-toggle"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setOpen((s) => {
                          const n = new Set(s);
                          if (n.has(key)) n.delete(key);
                          else n.add(key);
                          return n;
                        })
                      }
                    >
                      <span>{g.name || `Groupe ${g.id}`}</span>
                      <em>
                        {onCount}/{childIds.length}
                      </em>
                      <i aria-hidden="true">{isOpen ? "▴" : "▾"}</i>
                    </button>
                  </div>
                  {isOpen && g.shown.map((c) => (
                    <label key={c.id} className={`bp-item${selected.has(c.id) ? " is-on" : ""}`}>
                      <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                      <span className="bp-name" title={c.name}>{c.name || `Bouquet ${c.id}`}</span>
                      {(c.adult || g.adult) && <span className="bp-adult">18+</span>}
                    </label>
                  ))}
                </div>
              );
            })}
            {groups.length === 0 && <p className="bp-empty">Aucun bouquet ne correspond.</p>}
          </div>
        </div>

        {/* Colonne 2 : l'ordre des bouquets cochés, un par un */}
        <div className="bp-order">
          <span className="bp-order-title">
            Ordre d&apos;affichage <em>({order[tab].length})</em>
          </span>
          {order[tab].length === 0 ? (
            <p className="bp-empty">Aucun bouquet coché.</p>
          ) : (
            <ol>
              {order[tab].map((id, i) => {
                const it = info.get(id);
                return (
                  <li
                    key={id}
                    draggable
                    onDragStart={() => (drag.current = i)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (drag.current != null) move(drag.current, i);
                      drag.current = null;
                    }}
                  >
                    <span className="bp-grip" aria-hidden="true">⠿</span>
                    <span className="bp-pos">{i + 1}</span>
                    <span className="bp-order-name" title={it?.name}>
                      {it?.name || `Bouquet ${id}`}
                      {it?.group && <small>{it.group}</small>}
                    </span>
                    <span className="bp-arrows">
                      <button type="button" aria-label="Tout en haut" title="Tout en haut" disabled={i === 0} onClick={() => move(i, 0)}>
                        ⤒
                      </button>
                      <button type="button" aria-label="Monter" disabled={i === 0} onClick={() => move(i, i - 1)}>
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label="Descendre"
                        disabled={i === order[tab].length - 1}
                        onClick={() => move(i, i + 1)}
                      >
                        ↓
                      </button>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      <p className="bp-note">
        Votre sélection et votre ordre sont appliqués automatiquement à votre
        ligne lors de l&apos;activation. Les bouquets adultes (18+) ne sont
        ajoutés que si vous les cochez.
      </p>
    </div>
  );
}
