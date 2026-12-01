"use server";

import { createClient } from "@/lib/supabase/server";

export type OnlineResult = { ok: true; kind: "accepted" | "declined"; total?: number } | { ok: false; error: string } | null;

const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

/** Customer accepts from the emailed link (no login – the link's token is checked by the database). */
export async function acceptOnline(_prev: OnlineResult, formData: FormData): Promise<OnlineResult> {
  const token = String(formData.get("token") ?? "");
  if (!isUuid(token)) return { ok: false, error: "This link isn't valid." };
  if (formData.get("agree") !== "on") return { ok: false, error: "Please tick to confirm you accept the estimate." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_public_estimate", {
    p_token: token,
    p_optional_ids: formData.getAll("optional").map(String).filter(isUuid),
    p_name: String(formData.get("name") ?? ""),
    p_note: String(formData.get("note") ?? ""),
  });
  if (error) return { ok: false, error: "Something went wrong. Please try again or give us a call." };
  if (!data?.ok) return { ok: false, error: data?.error ?? "Something went wrong." };
  return { ok: true, kind: "accepted", total: Number(data.total) };
}

export async function declineOnline(_prev: OnlineResult, formData: FormData): Promise<OnlineResult> {
  const token = String(formData.get("token") ?? "");
  if (!isUuid(token)) return { ok: false, error: "This link isn't valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decline_public_estimate", {
    p_token: token, p_name: String(formData.get("name") ?? ""), p_note: String(formData.get("note") ?? ""),
  });
  if (error) return { ok: false, error: "Something went wrong. Please try again or give us a call." };
  if (!data?.ok) return { ok: false, error: data?.error ?? "Something went wrong." };
  return { ok: true, kind: "declined" };
}
