"use server";

import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { LOCK_COOKIE, UNLOCK_COOKIE, isUnlocked, readUnlockToken } from "@/lib/applock";

type Res = { ok: boolean; error?: string; [k: string]: unknown };

async function call(body: Record<string, unknown>): Promise<Res> {
  const supabase = await createClient();
  const { data, error } = await supabase.functions.invoke("app-lock", { body });
  if (error) return { ok: false, error: "Couldn't reach the server – please try again" };
  return data as Res;
}

async function me() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ? String(data.claims.sub) : null;
}

const secure = process.env.NODE_ENV === "production";

async function saveToken(token: string, device: string) {
  const jar = await cookies();
  const p = await readUnlockToken(token);
  if (!p || p.d !== device) return false;
  jar.set(LOCK_COOKIE, device, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: 400 * 24 * 3600 });
  jar.set(UNLOCK_COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: Math.max(60, p.e - Math.floor(Date.now() / 1000)) });
  return true;
}

async function currentDevice() {
  return (await cookies()).get(LOCK_COOKIE)?.value ?? null;
}
async function currentToken() {
  return (await cookies()).get(UNLOCK_COOKIE)?.value ?? null;
}

/** What the unlock screen and settings need to know about this phone. */
export async function lockStatus() {
  const device = await currentDevice();
  if (!device) return { on: false as const };
  const r = await call({ action: "status", device });
  if (!r.ok) return { on: false as const, state: r.state as string | undefined, error: r.error };
  return {
    on: true as const, device,
    hasPin: !!r.has_pin, pinLength: Number(r.pin_length) || 0, hasPasskey: !!r.has_passkey,
    credentialId: (r.credential_id as string) ?? null, triesLeft: Number(r.tries_left) || 0,
  };
}

/** Unlock automatically straight after a password / email-link sign-in. */
export async function unlockAfterSignIn() {
  const device = await currentDevice();
  if (!device) return { ok: true };
  const r = await call({ action: "fresh", device });
  if (r.ok && (await saveToken(String(r.token), device))) return { ok: true };
  if (r.state === "missing" || r.state === "other") { await clearLockCookies(); return { ok: true }; }
  return { ok: false };
}

/** The lock cookie points at a device that isn't this user's (or has no unlock method left): stop locking. */
export async function forgetDevice() {
  const device = await currentDevice();
  if (!device) return { ok: true };
  const supabase = await createClient();
  const { data } = await supabase.rpc("app_device_check", { p_device: device });
  if (data === "mine") return { ok: false };
  await clearLockCookies();
  return { ok: true };
}

async function clearLockCookies() {
  const jar = await cookies();
  jar.delete(LOCK_COOKIE);
  jar.delete(UNLOCK_COOKIE);
}

export async function getChallenge() {
  const device = await currentDevice();
  if (!device) return { ok: false, error: "The app lock isn't on" } as Res;
  return call({ action: "challenge", device });
}

export async function unlockWithPin(pin: string) {
  const device = await currentDevice();
  if (!device) return { ok: true } as Res;
  const r = await call({ action: "unlock_pin", device, pin });
  if (r.ok) { await saveToken(String(r.token), device); return { ok: true } as Res; }
  return r;
}

export async function unlockWithPasskey(a: { credential_id: string; client_data: string; auth_data: string; signature: string }) {
  const device = await currentDevice();
  if (!device) return { ok: true } as Res;
  const r = await call({ action: "unlock_passkey", device, ...a });
  if (r.ok) { await saveToken(String(r.token), device); return { ok: true } as Res; }
  return r;
}

/** Keeps an open app unlocked while it's in use. */
export async function refreshUnlock() {
  const device = await currentDevice();
  if (!device) return { ok: true };
  const r = await call({ action: "refresh", device, token: await currentToken() });
  if (r.ok) { await saveToken(String(r.token), device); return { ok: true }; }
  return { ok: false };
}

export async function lockNow() {
  (await cookies()).delete(UNLOCK_COOKIE);
  return { ok: true };
}

// ---- Settings (only while unlocked) ----

/** Turns the lock on for this phone/browser. */
export async function turnOnLock(label: string) {
  const uid = await me();
  if (!uid) return { ok: false, error: "Please sign in again" } as Res;
  const existing = await currentDevice();
  if (existing) {
    // already on and unlocked → nothing to do; on but locked → not allowed from here
    if (await isUnlocked(existing, (await currentToken()) ?? undefined, uid)) return { ok: true } as Res;
    const supabase = await createClient();
    const { data } = await supabase.rpc("app_device_check", { p_device: existing });
    if (data === "mine") return { ok: false, error: "Please unlock first" } as Res;
  }
  const r = await call({ action: "register", label });
  if (!r.ok) return r;
  await saveToken(String(r.token), String(r.device));
  return { ok: true } as Res;
}

async function withToken(body: Record<string, unknown>) {
  const device = await currentDevice();
  if (!device) return { ok: false, error: "The app lock isn't on" } as Res;
  return call({ ...body, device, token: await currentToken() });
}

export async function setPin(pin: string) {
  return withToken({ action: "set_pin", pin });
}
export async function removePin() {
  return withToken({ action: "remove_pin" });
}
export async function addPasskey(a: { credential_id: string; public_key: string; alg: number; client_data: string }) {
  return withToken({ action: "add_passkey", ...a });
}
export async function removePasskey() {
  return withToken({ action: "remove_passkey" });
}
export async function turnOffLock() {
  const r = await withToken({ action: "remove" });
  if (r.ok) await clearLockCookies();
  return r;
}
