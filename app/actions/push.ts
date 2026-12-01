"use server";

import { createClient } from "@/lib/supabase/server";

/** The public key phones need to sign up for notifications. */
export async function pushKey() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("push_public_key");
  if (data) return String(data);
  const { data: r } = await supabase.functions.invoke("push", { body: { type: "public_key" } });
  return (r as { key?: string } | null)?.key ?? null;
}

export async function pushStatus(endpoint: string | null) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_push_status", { p_endpoint: endpoint ?? "" });
  const d = (data ?? {}) as { subscribed?: boolean; devices?: number; prefs?: Record<string, boolean> };
  return { subscribed: !!d.subscribed, devices: Number(d.devices) || 0, prefs: d.prefs ?? {} };
}

export async function saveSubscription(sub: { endpoint: string; p256dh: string; auth: string }, ua: string) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_push_subscription", { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_ua: ua });
  return { ok: !error, error: error?.message };
}

export async function removeSubscription(endpoint: string) {
  const supabase = await createClient();
  await supabase.rpc("delete_push_subscription", { p_endpoint: endpoint });
  return { ok: true };
}

export async function setNotifyPref(key: string, on: boolean) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_notify_pref", { p_key: key, p_on: on });
  return { ok: !error };
}

export async function sendTestPush() {
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke("push", { body: { type: "test" } });
  if (error) return { ok: false, error: "Couldn't reach the server – please try again" };
  return data as { ok: boolean; error?: string };
}
