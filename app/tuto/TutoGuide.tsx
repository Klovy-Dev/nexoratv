"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DEVICES, type CredKey } from "./guides";

export interface TutoCreds {
  id: number;
  label: string;
  kind: "line" | "mag" | "code";
  server: string;
  user: string;
  pass: string;
  m3u: string;
  mac: string;
  expired: boolean;
}

const LABELS: Record<CredKey, string> = {
  server: "Serveur / URL",
  user: "Utilisateur",
  pass: "Mot de passe",
  m3u: "Lien M3U",
  portal: "URL du portail",
  mac: "Adresse MAC",
};

function credValue(c: TutoCreds | null, k: CredKey): string {
  if (!c) return "";
  switch (k) {
    case "server":
    case "portal":
      return c.server;
    case "user":
      return c.user;
    case "pass":
      return c.pass;
    case "m3u":
      return c.m3u;
    case "mac":
      return c.mac;
  }
}

function CopyChip({ k, creds }: { k: CredKey; creds: TutoCreds | null }) {
  const value = credValue(creds, k);
  const [done, setDone] = useState(false);
  if (!value) {
    return <span className="tu-token is-empty">{`votre ${LABELS[k].toLowerCase()}`}</span>;
  }
  const short = k === "m3u" && value.length > 46 ? `${value.slice(0, 44)}…` : value;
  return (
    <button
      type="button"
      className={`tu-token${done ? " is-done" : ""}`}
      title="Copier"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        } catch {
          /* presse-papiers indisponible */
        }
      }}
    >
      <span>{short}</span>
      <i>{done ? "Copié ✓" : "Copier"}</i>
    </button>
  );
}

/**
 * Remplace les jetons {user}, {pass}… par les identifiants du client, et
 * met en évidence les codes à taper sur la TV : [[5141629]].
 */
function Rich({ text, creds }: { text: string; creds: TutoCreds | null }) {
  const parts = text.split(/\{(server|user|pass|m3u|portal|mac)\}|\[\[([^\]]+)\]\]/);
  // split avec 2 groupes : [texte, jeton, code, texte, jeton, code, …]
  const out: React.ReactNode[] = [];
  for (let i = 0; i < parts.length; i += 3) {
    if (parts[i]) out.push(<Fragment key={`t${i}`}>{parts[i]}</Fragment>);
    if (parts[i + 1]) out.push(<CopyChip key={`c${i}`} k={parts[i + 1] as CredKey} creds={creds} />);
    if (parts[i + 2]) out.push(<kbd key={`k${i}`} className="tu-kbd">{parts[i + 2]}</kbd>);
  }
  return <>{out}</>;
}

export default function TutoGuide({
  creds,
  loggedIn,
}: {
  creds: TutoCreds[];
  loggedIn: boolean;
}) {
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [appId, setAppId] = useState<string | null>(null);
  const [credId, setCredId] = useState<number | null>(creds[0]?.id ?? null);

  // Lien partageable : /tuto?appareil=firetv&appli=ibogold
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const d = DEVICES.find((x) => x.id === q.get("appareil"));
    if (d) {
      setDeviceId(d.id);
      const a = d.apps.find((x) => x.id === q.get("appli"));
      setAppId(a?.id ?? d.apps[0].id);
    }
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (deviceId) url.searchParams.set("appareil", deviceId);
    else url.searchParams.delete("appareil");
    if (appId) url.searchParams.set("appli", appId);
    else url.searchParams.delete("appli");
    window.history.replaceState(null, "", url);
  }, [deviceId, appId]);

  const device = DEVICES.find((d) => d.id === deviceId) ?? null;
  const app = device?.apps.find((a) => a.id === appId) ?? device?.apps[0] ?? null;

  // MAG → identifiants MAG ; sinon → ligne M3U en priorité.
  const usable = useMemo(
    () => creds.filter((c) => (device?.id === "mag" ? c.kind === "mag" : c.kind !== "mag")),
    [creds, device],
  );
  const current = usable.find((c) => c.id === credId) ?? usable[0] ?? null;

  const pick = (id: string) => {
    const d = DEVICES.find((x) => x.id === id)!;
    setDeviceId(id);
    setAppId(d.apps[0].id);
    requestAnimationFrame(() =>
      document.getElementById("tu-guide")?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };

  return (
    <div className="tu">
      {/* 1. Appareil */}
      <div className="tu-stage">
        <span className="tu-stage-num">1</span>
        <h2>Sur quel appareil regardez-vous ?</h2>
      </div>
      <div className="tu-devices">
        {DEVICES.map((d) => (
          <button
            key={d.id}
            type="button"
            className={`tu-device${d.id === deviceId ? " is-on" : ""}`}
            onClick={() => pick(d.id)}
            aria-pressed={d.id === deviceId}
          >
            <span className="tu-device-icon" aria-hidden="true">{d.icon}</span>
            <strong>{d.name}</strong>
            <small>{d.hint}</small>
          </button>
        ))}
      </div>

      {device && app && (
        <div id="tu-guide" className="tu-guide">
          {/* 2. Application */}
          <div className="tu-stage">
            <span className="tu-stage-num">2</span>
            <h2>Choisissez l&apos;application</h2>
          </div>
          <div className="tu-apps" role="tablist">
            {device.apps.map((a) => (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={a.id === app.id}
                className={`tu-app${a.id === app.id ? " is-on" : ""}`}
                onClick={() => setAppId(a.id)}
              >
                <strong>{a.name}</strong>
                {a.tag && <small>{a.tag}</small>}
              </button>
            ))}
          </div>

          {/* 3. Étapes */}
          <div className="tu-stage">
            <span className="tu-stage-num">3</span>
            <h2>
              Installer {app.name} sur {device.name}
            </h2>
          </div>

          <div className="tu-layout">
            <ol className="tu-steps" key={`${device.id}-${app.id}`}>
              <li className="tu-intro">
                <p>{app.summary}</p>
              </li>
              {app.steps.map((s, i) => (
                <li key={i} className="tu-step" style={{ animationDelay: `${i * 60}ms` }}>
                  <span className="tu-step-num">{i + 1}</span>
                  <div>
                    <h3>{s.title}</h3>
                    <p>
                      <Rich text={s.text} creds={current} />
                    </p>
                    {s.tip && (
                      <p className="tu-tip">
                        <b>Astuce</b> <Rich text={s.tip} creds={current} />
                      </p>
                    )}
                  </div>
                </li>
              ))}
              <li className="tu-done">
                <span aria-hidden="true">🎉</span> C&apos;est prêt ! Un souci ?{" "}
                <a href="#tu-depannage">Consultez le dépannage</a> ou{" "}
                <Link href="/contact">écrivez-nous</Link>.
              </li>
            </ol>

            <aside className="tu-creds">
              <h3>Vos informations</h3>
              {!loggedIn ? (
                <>
                  <p className="muted">
                    Connectez-vous pour voir vos identifiants directement dans
                    les étapes, prêts à copier.
                  </p>
                  <Link href="/connexion?next=/tuto" className="btn btn-primary btn-block">
                    Se connecter
                  </Link>
                </>
              ) : usable.length === 0 ? (
                <>
                  <p className="muted">
                    {device.id === "mag"
                      ? "Aucun abonnement « Boîtier MAG » sur votre compte."
                      : "Aucun abonnement actif sur votre compte pour le moment."}
                  </p>
                  <Link href="/commander" className="btn btn-primary btn-block">
                    Voir les offres
                  </Link>
                </>
              ) : (
                <>
                  {usable.length > 1 && (
                    <select
                      className="select"
                      value={current?.id}
                      onChange={(e) => setCredId(Number(e.target.value))}
                      aria-label="Abonnement"
                    >
                      {usable.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                          {c.expired ? " (expiré)" : ""}
                        </option>
                      ))}
                    </select>
                  )}
                  {current?.expired && (
                    <p className="tu-warn">Cet abonnement est expiré : prolongez-le depuis votre espace.</p>
                  )}
                  <dl>
                    {app.needs.map((k) => (
                      <div key={k}>
                        <dt>{LABELS[k]}</dt>
                        <dd>
                          <CopyChip k={k} creds={current} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <Link href="/profil" className="tu-creds-link">
                    Tous mes identifiants →
                  </Link>
                </>
              )}
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
