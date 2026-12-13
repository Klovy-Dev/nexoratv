"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { telegramLinkUrl, unlinkTelegram } from "@/lib/telegram-bot";

/** Ouvre le bot Telegram avec un jeton à usage unique pour relier le compte. */
export async function linkTelegramAction(): Promise<void> {
  const user = await requireUser();
  redirect(await telegramLinkUrl(user.id));
}

export async function unlinkTelegramAction(): Promise<void> {
  const user = await requireUser();
  await unlinkTelegram(user.id);
  revalidatePath("/profil");
  redirect("/profil?onglet=compte");
}
