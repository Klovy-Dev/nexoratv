import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { subscriptionById } from "@/lib/data";
import { getPackageBouquets, type PackageBouquets } from "@/lib/goldenott";
import { prefsFromDb } from "@/lib/content-prefs";
import BouquetForm from "./BouquetForm";

export const metadata: Metadata = { title: "Modifier mes bouquets" };
export const dynamic = "force-dynamic";

/** Le client change les bouquets (et leur ordre) d'un abonnement existant. */
export default async function MyBouquetsPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const sub = await subscriptionById(Number((await params).id));
  if (!sub || sub.user_id !== user.id) notFound();
  if (sub.is_trial || sub.provider !== "goldenott" || !sub.provider_ref || !sub.package_id || sub.provider_kind === "code") {
    redirect("/profil");
  }

  let catalog: PackageBouquets | null = null;
  try {
    catalog = await getPackageBouquets(sub.package_id);
  } catch (err) {
    console.error("[bouquets] catalogue illisible :", err);
  }
  const row = (await sql`SELECT bouquet_prefs FROM subscriptions WHERE id = ${sub.id}`) as unknown as {
    bouquet_prefs: unknown;
  }[];
  const current = prefsFromDb(row[0]?.bouquet_prefs);

  return (
    <section className="tu-hero">
      <div className="container" style={{ maxWidth: 1180 }}>
        <Link href="/profil" className="order-back">← Mon espace</Link>
        <span className="eyebrow" style={{ marginTop: 16 }}>Abonnement {sub.label}</span>
        <h1 style={{ fontSize: "clamp(1.8rem, 4vw, 2.6rem)", margin: "6px 0 10px" }}>
          Modifier mes <span className="neon-text">bouquets</span>
        </h1>
        <p className="lead" style={{ marginBottom: 24 }}>
          {current
            ? "Votre sélection actuelle est cochée. Ajoutez, retirez ou réordonnez vos bouquets."
            : "Cochez les bouquets que vous voulez garder et rangez-les dans l'ordre de votre choix."}
        </p>
        {catalog ? (
          <BouquetForm subId={sub.id} catalog={catalog} initialIds={current?.bouquets ?? null} />
        ) : (
          <div className="panel">
            <p>La liste des bouquets est momentanément indisponible. Réessayez plus tard ou écrivez-nous dans le chat.</p>
          </div>
        )}
      </div>
    </section>
  );
}
