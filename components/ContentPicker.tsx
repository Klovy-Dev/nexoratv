"use client";

import { useMemo, useRef, useState } from "react";
import type { BouquetGroup, BouquetKind, PackageBouquets } from "@/lib/goldenott";

const KINDS: { id: BouquetKind; label: string; icon: string }[] = [
  { id: "live", label: "Chaînes TV", icon: "📺" },
  { id: "vod", label: "Films", icon: "🎬" },
  { id: "series", label: "Séries", icon: "🍿" },
];

type Order = Record<BouquetKind, number[]>; // groupes cochés, dans l'ordre choisi

/**
 * Choix des bouquets à la commande : tous les groupes du forfait sont
 * affichés, le client coche ceux qu'il veut (et, au besoin, les
 * sous-bouquets) puis les range dans l'ordre souhaité.
 * Envoie content_bouquets = JSON des ID de sous-bouquets, dans l'ordre.
 */
export default function ContentPicker({ catalog }: { catalog: PackageBouquets }) {
  const kinds = KINDS.filter((k) => catalog[k.id].length > 0);
  const [tab, setTab] = useState<BouquetKind>(kinds[0]?.id ?? "live");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());

  // Par défaut : tout coché, dans l'ordre du forfait.
  const [order, setOrder] = useState<Order>(() => ({
    live: catalog.live.map((g) => g.id),
    vod: catalog.vod.map((g) => g.id),
    series: catalog.series.map((g) => g.id),
  }));
  const [off, setOff] = useState<Set<number>>(new Set()); // sous-bouquets décochés

  const groupsById = useMemo(() => {
    const m = new Map<string, BouquetGroup>();
    for (const k of KINDS) for (const g of catalog[k.id]) m.set(`${k.id}:${g.id}`, g);
    return m;
  }, [catalog]);
  const groupOf = (kind: BouquetKind, id: number) => groupsById.get(`${kind}:${id}`)!;

  // Liste envoyée : sous-bouquets cochés, groupe par groupe dans l'ordre choisi.
  const ids = useMemo(() => {
    const out: number[] = [];
    for (const k of KINDS) {
      for (const gid of order[k.id]) {
        for (const c of groupOf(k.id, gid).childs) if (!off.has(c.id)) out.push(c.id);
      }
    }
    return [...new Set(out)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order, off]);

  const isOn = (kind: BouquetKind, gid: number) => order[kind].includes(gid);

  const toggleGroup = (kind: BouquetKind, g: BouquetGroup) => {
    setOrder((o) => ({
      ...o,
      [kind]: o[kind].includes(g.id) ? o[kind].filter((x) => x !== g.id) : [...o[kind], g.id],
    }));
    // (re)cocher un groupe recoche tous ses sous-bouquets
    setOff((s) => {
      const n = new Set(s);
      for (const c of g.childs) n.delete(c.id);
      return n;
    });
  };

  const toggleChild = (kind: BouquetKind, g: BouquetGroup, childId: number) => {
    const n = new Set(off);
    if (n.has(childId)) n.delete(childId);
    else n.add(childId);
    setOff(n);
    const remaining = g.childs.filter((c) => !n.has(c.id)).length;
    if (remaining === 0 && isOn(kind, g.id)) setOrder((o) => ({ ...o, [kind]: o[kind].filter((x) => x !== g.id) }));
    if (remaining > 0 && !isOn(kind, g.id)) setOrder((o) => ({ ...o, [kind]: [...o[kind], g.id] }));
  };

  const setAll = (kind: BouquetKind, on: boolean) => {
    setOrder((o) => ({ ...o, [kind]: on ? catalog[kind].map((g) => g.id) : [] }));
    if (on) {
      setOff((s) => {
        const n = new Set(s);
        for (const g of catalog[kind]) for (const c of g.childs) n.delete(c.id);
        return n;
      });
    }
  };

  const move = (kind: BouquetKind, from: number, to: number) => {
    setOrder((o) => {
      const list = [...o[kind]];
      if (to < 0 || to >= list.length) return o;
      const [x] = list.splice(from, 1);
      list.splice(to, 0, x);
      return { ...o, [kind]: list };
    });
  };

  // Glisser-déposer dans la colonne « Ordre » (souris) ; flèches ↑ ↓ partout.
  const drag = useRef<number | null>(null);

  const q = query.trim().toLowerCase();
  const visible = catalog[tab].filter(
    (g) =>
      !q ||
      g.name.toLowerCase().includes(q) ||
      g.childs.some((c) => c.name.toLowerCase().includes(q)),
  );
  const total = (k: BouquetKind) => catalog[k].length;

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
      {ids.length === 0 && <p className="bp-warn">Cochez au moins un bouquet pour continuer.</p>}

      <div className="bp-head">
        <strong>Vos bouquets</strong>
        <small>
          Cochez ce que vous voulez regarder, puis rangez vos bouquets dans
          l&apos;ordre où ils apparaîtront dans votre application.
        </small>
      </div>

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
              {order[k.id].length}/{total(k.id)}
            </em>
          </button>
        ))}
      </div>

      <div className="bp-body">
        {/* Colonne 1 : tous les bouquets à cocher */}
        <div className="bp-all">
          <div className="bp-tools">
            <input
              type="search"
              className="input"
              placeholder="Rechercher un bouquet, un pays…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="button" className="bp-link" onClick={() => setAll(tab, true)}>
              Tout cocher
            </button>
            <button type="button" className="bp-link" onClick={() => setAll(tab, false)}>
              Tout décocher
            </button>
          </div>
          <ul className="bp-list">
            {visible.map((g) => {
              const key = `${tab}:${g.id}`;
              const on = isOn(tab, g.id);
              const kept = g.childs.filter((c) => !off.has(c.id)).length;
              const expanded = open.has(key) || (!!q && g.childs.length > 1);
              return (
                <li key={key} className={on ? "is-on" : ""}>
                  <div className="bp-group">
                    <label>
                      <input type="checkbox" checked={on} onChange={() => toggleGroup(tab, g)} />
                      <span className="bp-name">{g.name || `Bouquet ${g.id}`}</span>
                      {g.adult && <span className="bp-adult">18+</span>}
                    </label>
                    {g.childs.length > 1 && (
                      <button
                        type="button"
                        className="bp-expand"
                        aria-expanded={expanded}
                        onClick={() =>
                          setOpen((s) => {
                            const n = new Set(s);
                            if (n.has(key)) n.delete(key);
                            else n.add(key);
                            return n;
                          })
                        }
                      >
                        {on && kept < g.childs.length ? `${kept}/${g.childs.length}` : g.childs.length}{" "}
                        <span aria-hidden="true">{expanded ? "▴" : "▾"}</span>
                      </button>
                    )}
                  </div>
                  {expanded && g.childs.length > 1 && (
                    <ul className="bp-childs">
                      {g.childs.map((c) => (
                        <li key={c.id}>
                          <label>
                            <input
                              type="checkbox"
                              checked={on && !off.has(c.id)}
                              onChange={() => toggleChild(tab, g, c.id)}
                            />
                            {c.name}
                            {c.adult && <span className="bp-adult">18+</span>}
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
            {visible.length === 0 && <li className="bp-empty">Aucun bouquet ne correspond.</li>}
          </ul>
        </div>

        {/* Colonne 2 : l'ordre des bouquets cochés */}
        <div className="bp-order">
          <span className="bp-order-title">Ordre d&apos;affichage</span>
          {order[tab].length === 0 ? (
            <p className="bp-empty">Aucun bouquet coché.</p>
          ) : (
            <ol>
              {order[tab].map((gid, i) => (
                <li
                  key={gid}
                  draggable
                  onDragStart={() => (drag.current = i)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (drag.current != null) move(tab, drag.current, i);
                    drag.current = null;
                  }}
                >
                  <span className="bp-grip" aria-hidden="true">⠿</span>
                  <span className="bp-pos">{i + 1}</span>
                  <span className="bp-order-name">{groupOf(tab, gid).name || `Bouquet ${gid}`}</span>
                  <span className="bp-arrows">
                    <button type="button" aria-label="Monter" disabled={i === 0} onClick={() => move(tab, i, i - 1)}>
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label="Descendre"
                      disabled={i === order[tab].length - 1}
                      onClick={() => move(tab, i, i + 1)}
                    >
                      ↓
                    </button>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      <p className="bp-note">
        Votre sélection et votre ordre sont appliqués automatiquement à votre
        ligne lors de l&apos;activation. Les bouquets adultes ne sont ajoutés
        que si votre abonnement inclut les chaînes adultes.
      </p>
    </div>
  );
}
