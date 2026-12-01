// App lock helpers shared by the proxy and server actions.
// The unlock token is signed by the app-lock edge function; we only check it here with the public key.

export const LOCK_COOKIE = "ft_lock"; // device id: this phone/browser has the app lock turned on
export const UNLOCK_COOKIE = "ft_unlock"; // short-lived signed token: unlocked right now

export type UnlockToken = { u: string; d: string; e: number };

let publicKey: CryptoKey | null = null;
let fetchedAt = 0;

async function getPublicKey() {
  if (publicKey) return publicKey;
  if (Date.now() - fetchedAt < 30_000) return null; // don't hammer the database before the key exists
  fetchedAt = Date.now();
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/app_lock_public_key`, {
    method: "POST",
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
  }).catch(() => null);
  const jwk = res && res.ok ? await res.json().catch(() => null) : null;
  if (!jwk || typeof jwk !== "object") return null;
  publicKey = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  return publicKey;
}

const unb64u = (s: string) => {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t + "===".slice((t.length + 3) % 4)), (c) => c.charCodeAt(0));
};

/** Returns the token's contents if it's genuine and not expired. */
export async function readUnlockToken(token: string | undefined | null): Promise<UnlockToken | null> {
  if (!token || !token.includes(".")) return null;
  try {
    const [body, sig] = token.split(".");
    const key = await getPublicKey();
    if (!key) return null;
    const good = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, unb64u(sig), new TextEncoder().encode(body));
    if (!good) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64u(body))) as UnlockToken;
    return p.e > Date.now() / 1000 ? p : null;
  } catch {
    return null;
  }
}

/** True when this browser has the lock on and it's currently unlocked for this user. */
export async function isUnlocked(device: string | undefined, token: string | undefined, uid: string) {
  const p = await readUnlockToken(token);
  return !!p && p.u === uid && p.d === device;
}
