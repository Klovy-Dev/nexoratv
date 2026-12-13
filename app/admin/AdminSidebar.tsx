"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BoltIcon,
  CheckIcon,
  UsersIcon,
  ReceiptIcon,
  TagIcon,
  TvIcon,
  BookIcon,
  LogIcon,
  ChartIcon,
  GiftIcon,
  MailIcon,
  ChatIcon,
} from "@/components/icons";

type Icon = typeof BoltIcon;
interface NavLink {
  href: string;
  label: string;
  icon: Icon;
}
interface NavGroup {
  id: string;
  label: string;
  links: NavLink[];
}

/** Menu admin rangé par catégories repliables. */
const GROUPS: NavGroup[] = [
  {
    id: "pilotage",
    label: "Pilotage",
    links: [
      { href: "/admin/dashboard", label: "Dashboard", icon: BoltIcon },
      { href: "/admin/journal", label: "Journal", icon: LogIcon },
    ],
  },
  {
    id: "ventes",
    label: "Ventes",
    links: [
      { href: "/admin/support", label: "Support (chat)", icon: ChatIcon },
      { href: "/admin", label: "Clients", icon: UsersIcon },
      { href: "/admin/commandes", label: "Commandes", icon: ReceiptIcon },
      { href: "/admin/offres", label: "Offres", icon: TagIcon },
    ],
  },
  {
    id: "marketing",
    label: "Marketing",
    links: [
      { href: "/admin/newsletter", label: "Newsletter", icon: MailIcon },
      { href: "/admin/concours", label: "Concours", icon: CheckIcon },
      { href: "/admin/avent", label: "Calendrier de l'avent", icon: GiftIcon },
    ],
  },
  {
    id: "contenu",
    label: "Contenu",
    links: [
      { href: "/admin/tuto", label: "Page Tuto", icon: BookIcon },
      { href: "/admin/playlist", label: "Playlists MAC", icon: TvIcon },
    ],
  },
  {
    id: "finances",
    label: "Finances",
    links: [{ href: "/admin/comptabilite", label: "Comptabilité", icon: ChartIcon }],
  },
];

const ALL_LINKS = GROUPS.flatMap((g) => g.links);
const STORAGE_KEY = "nx_admin_nav_closed";

export default function AdminSidebar({
  pendingOrders,
  unreadSupport = 0,
}: {
  pendingOrders: number;
  /** conversations du chat avec des messages client non lus */
  unreadSupport?: number;
}) {
  const badgeFor = (href: string) =>
    href === "/admin/commandes" ? pendingOrders : href === "/admin/support" ? unreadSupport : 0;
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Catégories repliées par l'admin (mémorisées dans le navigateur).
  const [closed, setClosed] = useState<Set<string>>(new Set());

  const isActive = (href: string) =>
    href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
  const current = ALL_LINKS.find((l) => isActive(l.href));
  const close = () => setOpen(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
      if (Array.isArray(saved)) setClosed(new Set(saved.map(String)));
    } catch {
      /* stockage indisponible */
    }
  }, []);

  // Referme le menu mobile au changement de page.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const toggleGroup = (id: string) =>
    setClosed((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify([...n]));
      } catch {
        /* stockage indisponible */
      }
      return n;
    });

  const renderLink = (l: NavLink) => {
    const active = isActive(l.href);
    const Icon = l.icon;
    return (
      <Link key={l.href} href={l.href} className={active ? "active" : ""} onClick={close}>
        <Icon size={18} />
        <span>{l.label}</span>
        {badgeFor(l.href) > 0 && <span className="admin-sidebar-badge">{badgeFor(l.href)}</span>}
      </Link>
    );
  };

  const renderGroups = () =>
    GROUPS.map((g) => {
      const hasActive = g.links.some((l) => isActive(l.href));
      const isOpen = hasActive || !closed.has(g.id);
      const badge = g.links.some((l) => badgeFor(l.href) > 0);
      return (
        <div key={g.id} className={`admin-nav-group${isOpen ? " is-open" : ""}`}>
          <button
            type="button"
            className="admin-nav-group-head"
            aria-expanded={isOpen}
            onClick={() => !hasActive && toggleGroup(g.id)}
            disabled={hasActive}
          >
            <span>{g.label}</span>
            {!isOpen && badge && <span className="admin-burger-dot" aria-hidden="true" />}
            <i className="admin-nav-chevron" aria-hidden="true" />
          </button>
          {isOpen && <div className="admin-nav-group-links">{g.links.map(renderLink)}</div>}
        </div>
      );
    });

  return (
    <>
      {/* Sidebar verticale — bureau uniquement (voir CSS, masquée <880px) */}
      <nav className="admin-sidebar">{renderGroups()}</nav>

      {/* Barre + bouton menu — téléphone/tablette uniquement (<880px) */}
      <div className="admin-mobile-bar">
        <button
          type="button"
          className={`burger${open ? " open" : ""}`}
          aria-label="Menu de navigation"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <span />
          <span />
          <span />
          {(pendingOrders > 0 || unreadSupport > 0) && current?.href !== "/admin/commandes" && (
            <span className="admin-burger-dot" aria-hidden="true" />
          )}
        </button>
        <span className="admin-mobile-bar-label">
          {current ? (
            <>
              <current.icon size={16} /> {current.label}
            </>
          ) : (
            "Menu"
          )}
        </span>
      </div>

      <div className={`admin-nav-drawer${open ? " open" : ""}`}>{renderGroups()}</div>
      {open && <div className="admin-nav-backdrop" onClick={close} />}
    </>
  );
}
