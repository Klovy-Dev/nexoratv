import postgres from "postgres";

/**
 * Interrupteur « maintenance » en base (app_meta.maintenance = 'on'),
 * changé depuis le bot Telegram (/maintenance on|off) sans redéploiement.
 * Lu par le middleware (runtime Node) avec un cache de 20 s par instance.
 * Volontairement sans "server-only" ni lib/db (importé par le middleware).
 */

type Client = ReturnType<typeof postgres>;
const g = globalThis as unknown as { __nxMaintPg?: Client; __nxMaint?: { on: boolean; at: number } };

function client(): Client | null {
  const url =
    process.env.VERCEL_ENV === "preview" ? process.env.DEVDB_DATABASE_URL : process.env.DATABASE_URL;
  if (!url) return null;
  g.__nxMaintPg ??= postgres(url, { max: 1, idle_timeout: 20, connect_timeout: 5, prepare: false });
  return g.__nxMaintPg;
}

export async function maintenanceFlag(): Promise<boolean> {
  const c = g.__nxMaint;
  if (c && Date.now() - c.at < 20_000) return c.on;
  let on = false;
  try {
    const db = client();
    if (db) {
      const rows = await db`SELECT value FROM app_meta WHERE key = 'maintenance'`;
      on = rows[0]?.value === "on";
    }
  } catch {
    on = c?.on ?? false; // base injoignable : on garde le dernier état connu
  }
  g.__nxMaint = { on, at: Date.now() };
  return on;
}
