"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/actions/auth-actions";
import { initials } from "@/lib/validation";
import type { User } from "@/lib/types";
import { DISCORD_INVITE_URL, TELEGRAM_INVITE_URL } from "@/lib/community-links";

const LINKS = [
  { href: "/", label: "Accueil" },
  { href: "/commander", label: "Offres" },
  { href: "/catalogue", label: "Catalogue" },
  { href: "/tuto", label: "Installer" },
  { href: "/avis", label: "Avis" },
  { href: "/aide", label: "Aide" },
];

const MORE_LINKS = [
  { href: "/telecharger", label: "Télécharger l'app" },
  { href: "/concours", label: "Concours" },
];

const SOCIAL_LINKS = [
  { href: DISCORD_INVITE_URL, label: "Discord" },
  { href: TELEGRAM_INVITE_URL, label: "Telegram" },
];

export default function NavBar({ user }: { user: User | null }) {
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLLIElement>(null);
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);
  const moreActive = MORE_LINKS.some((l) => isActive(l.href));

  const close = () => setOpen(false);

  useEffect(() => {
    if (!accountOpen && !moreOpen) return;
    const onClick = (e: MouseEvent) => {
      if (!accountRef.current?.contains(e.target as Node)) setAccountOpen(false);
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [accountOpen, moreOpen]);

  useEffect(() => {
    setAccountOpen(false);
    setMoreOpen(false);
  }, [pathname]);

  return (
    <>
      <header className="site-header">
        <div className="container nav">
          <Link href="/" className="brand" onClick={close}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="NexoraTV" className="brand-logo" width={36} height={36} />
            <span>
              Nexora<span className="brand-accent">TV</span>
            </span>
          </Link>

          <ul className="nav-links">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={isActive(l.href) ? "active" : ""}>
                  {l.label}
                </Link>
              </li>
            ))}
            <li className={`nav-more${moreOpen ? " open" : ""}`} ref={moreRef}>
              <button
                type="button"
                className={`nav-more-trigger${moreActive ? " active" : ""}`}
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((v) => !v)}
              >
                Autres
                <span className="nav-more-chevron" aria-hidden="true">▾</span>
              </button>
              <div className="nav-more-menu">
                {MORE_LINKS.map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    className={isActive(l.href) ? "active" : ""}
                    onClick={() => setMoreOpen(false)}
                  >
                    {l.label}
                  </Link>
                ))}
                <span className="nav-more-menu-sep">Réseaux sociaux</span>
                {SOCIAL_LINKS.map((l) => (
                  <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">
                    {l.label}
                  </a>
                ))}
              </div>
            </li>
          </ul>

          <div className="nav-cta">
            <div className="nav-auth">
              {user ? (
                <div className={`nav-account${accountOpen ? " open" : ""}`} ref={accountRef}>
                  <button
                    type="button"
                    className="nav-account-trigger"
                    aria-expanded={accountOpen}
                    onClick={() => setAccountOpen((v) => !v)}
                  >
                    <span className="nav-account-avatar">{initials(user.name)}</span>
                    <span>{user.name}</span>
                    <span className="nav-account-chevron" aria-hidden="true">▾</span>
                  </button>

                  <div className="nav-account-menu">
                    <div className="nav-account-menu-header">
                      <strong>{user.name}</strong>
                      <span>{user.email}</span>
                    </div>
                    <Link href="/profil" onClick={() => setAccountOpen(false)}>
                      Mon profil
                    </Link>
                    {user.role === "admin" && (
                      <Link href="/admin" onClick={() => setAccountOpen(false)}>
                        Admin
                      </Link>
                    )}
                    <form action={logoutAction} className="inline-form">
                      <button type="submit" className="danger">
                        Déconnexion
                      </button>
                    </form>
                  </div>
                </div>
              ) : (
                <>
                  <Link href="/connexion" className="btn btn-ghost">
                    Connexion
                  </Link>
                  <Link href="/inscription" className="btn btn-primary">
                    Inscription
                  </Link>
                </>
              )}
            </div>
            <button
              className={`burger${open ? " open" : ""}`}
              aria-label="Menu"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
            >
              <span />
              <span />
              <span />
            </button>
          </div>
        </div>

        <div className={`nav-drawer${open ? " open" : ""}`}>
          <nav className="nav-drawer-links">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={isActive(l.href) ? "active" : ""}
                onClick={close}
              >
                {l.label}
              </Link>
            ))}
            <details className="nav-drawer-group">
              <summary>
                Autres
                <span className="nav-drawer-group-chevron" aria-hidden="true">▾</span>
              </summary>
              <div className="nav-drawer-group-body">
                {MORE_LINKS.map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    className={isActive(l.href) ? "active" : ""}
                    onClick={close}
                  >
                    {l.label}
                  </Link>
                ))}
              </div>
            </details>
            <details className="nav-drawer-group">
              <summary>
                Réseaux sociaux
                <span className="nav-drawer-group-chevron" aria-hidden="true">▾</span>
              </summary>
              <div className="nav-drawer-group-body">
                {SOCIAL_LINKS.map((l) => (
                  <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" onClick={close}>
                    {l.label}
                  </a>
                ))}
              </div>
            </details>
          </nav>

          <div className="nav-drawer-account">
            {user ? (
              <>
                <div className="nav-drawer-user">
                  <span className="nav-drawer-avatar">{initials(user.name)}</span>
                  <div className="nav-drawer-user-info">
                    <strong>{user.name}</strong>
                    <span>{user.email}</span>
                  </div>
                </div>
                <Link href="/profil" className="btn btn-ghost btn-block" onClick={close}>
                  Mon profil
                </Link>
                {user.role === "admin" && (
                  <Link href="/admin" className="btn btn-ghost btn-block" onClick={close}>
                    Admin
                  </Link>
                )}
                <form action={logoutAction} className="inline-form">
                  <button type="submit" className="btn btn-danger btn-block" onClick={close}>
                    Déconnexion
                  </button>
                </form>
              </>
            ) : (
              <>
                <Link href="/connexion" className="btn btn-ghost btn-block" onClick={close}>
                  Connexion
                </Link>
                <Link href="/inscription" className="btn btn-primary btn-block" onClick={close}>
                  Inscription
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {open && <div className="nav-backdrop" onClick={close} />}
    </>
  );
}
