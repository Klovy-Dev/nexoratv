"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { sql } from "@/lib/db";
import { CONTENT_LANGS } from "@/lib/content-prefs";

const VALID = new Set<string>(["always", ...CONTENT_LANGS.map((l) => l.id)]);
const KINDS = new Set(["live", "vod", "series"]);

/**
 * Enregistre la langue de chaque groupe de bouquets affiché dans
 * /admin/bouquets. Champs : lang__<kind>__<groupId> (vide = non classé) et
 * name__<kind>__<groupId> (libellé, pour mémoire).
 */
export async function saveBouquetLangsAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const pkg = Number(formData.get("package_id")) || 0;

  let saved = 0;
  for (const [key, value] of formData.entries()) {
    const m = /^lang__(live|vod|series)__(\d+)$/.exec(key);
    if (!m || !KINDS.has(m[1])) continue;
    const [, kind, gid] = m;
    const groupId = Number(gid);
    const lang = String(value);
    const name = String(formData.get(`name__${kind}__${gid}`) ?? "").slice(0, 200);
    if (VALID.has(lang)) {
      await sql`
        INSERT INTO bouquet_langs (kind, group_id, group_name, lang, updated_at)
        VALUES (${kind}, ${groupId}, ${name}, ${lang}, now())
        ON CONFLICT (kind, group_id) DO UPDATE SET
          lang = EXCLUDED.lang, group_name = EXCLUDED.group_name, updated_at = now()
      `;
      saved++;
    } else {
      await sql`DELETE FROM bouquet_langs WHERE kind = ${kind} AND group_id = ${groupId}`;
    }
  }

  revalidatePath("/admin/bouquets");
  redirect(`/admin/bouquets?package=${pkg}&ok=${saved}`);
}
