import Link from "next/link";
import type { ReactNode } from "react";
import type { Viewport } from "next";
import { requireAdmin } from "@/lib/auth";
import { pendingOrdersCount } from "@/lib/data";
import { unreadThreadsCount } from "@/lib/support";
import AdminSidebar from "./AdminSidebar";

// Panel admin = outil interne (pas du contenu public) : on bloque le
// pinch-to-zoom pour un rendu proche d'une appli native sur téléphone.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = await requireAdmin();
  const [pending, unreadSupport] = await Promise.all([pendingOrdersCount(), unreadThreadsCount()]);

  // Même design néon que le site public (app/neo.css), adapté à l'admin.
  return (
    <div className="neo neo-admin admin-shell">
      <div className="neo-bg" aria-hidden="true" />
      <header className="admin-shell-header">
        <Link href="/admin" className="admin-shell-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={28} height={28} />
          Nexora<span>TV</span> <em>Admin</em>
        </Link>
        <div className="admin-shell-user">
          <span className="admin-shell-email">{me.email}</span>
          <Link href="/" className="btn btn-ghost btn-sm" aria-label="Retour au site">
            <span aria-hidden="true">←</span>
            <span className="admin-shell-back-label">Retour au site</span>
          </Link>
        </div>
      </header>

      <div className="admin-shell-body">
        <AdminSidebar pendingOrders={pending} unreadSupport={unreadSupport} />
        <main className="admin-shell-main">{children}</main>
      </div>
    </div>
  );
}
