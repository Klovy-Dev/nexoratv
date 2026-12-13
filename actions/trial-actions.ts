"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { confirmVerificationCode, sendVerificationCode } from "@/lib/trial-guard";
import { str } from "@/lib/validation";
import type { FormState } from "@/lib/types";

/** Envoie (ou renvoie) le code de confirmation à l'adresse du compte. */
export async function sendEmailCodeAction(
  _prev: FormState,
  _formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const error = await sendVerificationCode(user.id);
  return error ? { fieldErrors: [error] } : { ok: true };
}

/** Vérifie le code saisi ; la page d'essai se recharge alors avec le formulaire. */
export async function confirmEmailCodeAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const error = await confirmVerificationCode(user.id, str(formData.get("code")));
  if (error) return { fieldErrors: [error] };
  const back = str(formData.get("back"));
  if (/^\/commander\/\d+$/.test(back)) revalidatePath(back);
  return { ok: true };
}
