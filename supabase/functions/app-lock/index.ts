// App lock for the FogoTech phone app: PIN and passkey (Face ID / fingerprint / phone screen lock).
// Called by the website's server with the signed-in user's token. Issues short-lived signed unlock tokens
// that the website checks on every page. Only this function can read or change the app_devices table.
import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
// Websites the app runs on (passkeys belong to one of these)
const HOSTS = ["portal.fogotech.co.uk", "www.fogotech.co.uk", "fogotech.co.uk", "fogotech-platform.vercel.app", "localhost"];
function originOk(origin: string) {
  if (origin.startsWith("android:apk-key-hash:")) return true; // installed app on Android
  try {
    const u = new URL(origin);
    return HOSTS.includes(u.hostname) && (u.protocol === "https:" || u.hostname === "localhost");
  } catch { return false; }
}
const TOKEN_MINUTES = 20;
const MAX_PIN_TRIES = 5;
const FRESH_LOGIN_SECONDS = 600;

const enc = new TextEncoder();
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t + "===".slice((t.length + 3) % 4)), (c) => c.charCodeAt(0));
};
const sha256 = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", b));
const eq = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const concat = (a: Uint8Array, b: Uint8Array) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const ok = (data: Record<string, unknown> = {}) => Response.json({ ok: true, ...data });
const fail = (error: string, data: Record<string, unknown> = {}) => Response.json({ ok: false, error, ...data });

// ---- Signing key (created on first use, kept in the database) ----
let signKey: CryptoKey | null = null;
let verifyKey: CryptoKey | null = null;
async function keys() {
  if (signKey && verifyKey) return { signKey, verifyKey };
  let { data } = await admin.from("app_lock_keys").select("private_jwk, public_jwk").eq("id", 1).maybeSingle();
  if (!data) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    const private_jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
    const public_jwk = await crypto.subtle.exportKey("jwk", kp.publicKey);
    await admin.from("app_lock_keys").upsert({ id: 1, private_jwk, public_jwk }, { onConflict: "id", ignoreDuplicates: true });
    ({ data } = await admin.from("app_lock_keys").select("private_jwk, public_jwk").eq("id", 1).single());
  }
  signKey = await crypto.subtle.importKey("jwk", data!.private_jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  verifyKey = await crypto.subtle.importKey("jwk", data!.public_jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  return { signKey, verifyKey };
}

async function issue(uid: string, device: string) {
  const { signKey } = await keys();
  const exp = Math.floor(Date.now() / 1000) + TOKEN_MINUTES * 60;
  const body = b64u(enc.encode(JSON.stringify({ u: uid, d: device, e: exp })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signKey, enc.encode(body)));
  await admin.from("app_devices").update({ last_unlock_at: new Date().toISOString(), failed_attempts: 0 }).eq("id", device);
  return { token: `${body}.${b64u(sig)}`, expires: exp };
}

async function checkToken(token: unknown, uid: string, device: string) {
  if (typeof token !== "string" || !token.includes(".")) return false;
  const [body, sig] = token.split(".");
  const { verifyKey } = await keys();
  const good = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifyKey, unb64u(sig), enc.encode(body)).catch(() => false);
  if (!good) return false;
  const p = JSON.parse(new TextDecoder().decode(unb64u(body)));
  return p.u === uid && p.d === device && p.e > Date.now() / 1000;
}

// ---- PIN ----
async function hashPin(pin: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 150000 }, key, 256));
}
function weakPin(pin: string) {
  if (/^(\d)\1+$/.test(pin)) return true;
  const up = "0123456789", down = "9876543210";
  return up.includes(pin) || down.includes(pin);
}

// ---- WebAuthn ----
function derToRaw(der: Uint8Array) {
  // SEQUENCE { INTEGER r, INTEGER s } -> r||s (32 bytes each)
  let i = 2;
  if (der[1] & 0x80) i = 2 + (der[1] & 0x7f);
  const read = () => {
    if (der[i++] !== 0x02) throw new Error("bad signature");
    const len = der[i++];
    let v = der.slice(i, i + len); i += len;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    const out = new Uint8Array(32); out.set(v, 32 - v.length); return out;
  };
  return concat(read(), read());
}

function readClientData(b64: unknown, type: string, challenge: string | null, expires: string | null) {
  if (typeof b64 !== "string") throw new Error("Missing client data");
  const bytes = unb64u(b64);
  const cd = JSON.parse(new TextDecoder().decode(bytes));
  if (cd.type !== type) throw new Error("Wrong passkey response");
  if (!challenge || cd.challenge !== challenge || !expires || new Date(expires) < new Date()) throw new Error("This request expired – please try again");
  if (!originOk(String(cd.origin))) throw new Error(`Wrong website (${cd.origin})`);
  return { bytes, origin: cd.origin as string };
}

async function verifyAssertion(dev: Record<string, any>, b: Record<string, any>) {
  const { bytes: cdBytes, origin } = readClientData(b.client_data, "webauthn.get", dev.challenge, dev.challenge_expires);
  const authData = unb64u(String(b.auth_data ?? ""));
  if (authData.length < 37) throw new Error("Bad passkey response");
  void origin;
  const hashes = await Promise.all(HOSTS.map((h) => sha256(enc.encode(h))));
  if (!hashes.some((h) => eq(authData.slice(0, 32), h))) throw new Error("Wrong website (passkey)");
  const flags = authData[32];
  if (!(flags & 0x01) || !(flags & 0x04)) throw new Error("Your phone didn't confirm it was you");
  const count = new DataView(authData.buffer, authData.byteOffset + 33, 4).getUint32(0);
  if (Number(dev.sign_count) > 0 && count <= Number(dev.sign_count)) throw new Error("This passkey looks copied");
  const signed = concat(authData, await sha256(cdBytes));
  const spki = unb64u(dev.public_key);
  const sig = unb64u(String(b.signature ?? ""));
  let good = false;
  if (dev.alg === -7) {
    const k = await crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    good = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, derToRaw(sig), signed);
  } else if (dev.alg === -257) {
    const k = await crypto.subtle.importKey("spki", spki, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    good = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", k, sig, signed);
  } else if (dev.alg === -8) {
    const k = await crypto.subtle.importKey("spki", spki, { name: "Ed25519" }, false, ["verify"]);
    good = await crypto.subtle.verify("Ed25519", k, sig, signed);
  }
  if (!good) throw new Error("Passkey check failed");
  return count;
}

Deno.serve(async (req) => {
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: me } = await admin.auth.getUser(jwt);
    if (!me?.user) return fail("Please sign in again", { signed_out: true });
    const uid = me.user.id;
    const b = await req.json();
    const action = String(b.action ?? "");

    if (action === "register") {
      const { data, error } = await admin.from("app_devices").insert({ user_id: uid, label: String(b.label ?? "").slice(0, 80) || null }).select("id").single();
      if (error) throw error;
      return ok({ device: data.id, ...(await issue(uid, data.id)) });
    }

    if (action === "refresh") {
      // keep an open app unlocked while it's being used
      const { data: dev } = await admin.from("app_devices").select("id, user_id").eq("id", b.device).maybeSingle();
      if (!dev || dev.user_id !== uid || !(await checkToken(b.token, uid, dev.id))) return fail("locked");
      return ok(await issue(uid, dev.id));
    }

    const { data: dev } = await admin.from("app_devices").select("*").eq("id", b.device ?? "00000000-0000-0000-0000-000000000000").maybeSingle();
    if (!dev) return fail("missing", { state: "missing" });
    if (dev.user_id !== uid) return fail("other", { state: "other" });

    switch (action) {
      case "status":
        return ok({
          has_pin: !!dev.pin_hash, pin_length: dev.pin_length, has_passkey: !!dev.credential_id,
          credential_id: dev.credential_id, tries_left: MAX_PIN_TRIES - dev.failed_attempts,
        });

      case "fresh": {
        // Just signed in with a password or email link: that counts as unlocking
        const payload = JSON.parse(new TextDecoder().decode(unb64u(jwt.split(".")[1])));
        const last = Math.max(0, ...(payload.amr ?? []).map((a: { timestamp?: number }) => Number(a.timestamp) || 0));
        if (Date.now() / 1000 - last > FRESH_LOGIN_SECONDS) return fail("not fresh");
        return ok(await issue(uid, dev.id));
      }

      case "challenge": {
        const challenge = b64u(crypto.getRandomValues(new Uint8Array(32)));
        await admin.from("app_devices").update({ challenge, challenge_expires: new Date(Date.now() + 5 * 60_000).toISOString() }).eq("id", dev.id);
        return ok({ challenge, credential_id: dev.credential_id });
      }

      case "unlock_pin": {
        if (!dev.pin_hash) return fail("No PIN is set on this device");
        const pin = String(b.pin ?? "");
        const good = /^\d{4,6}$/.test(pin) && eq(await hashPin(pin, unb64u(dev.pin_salt)), unb64u(dev.pin_hash));
        if (good) return ok(await issue(uid, dev.id));
        const tries = dev.failed_attempts + 1;
        if (tries >= MAX_PIN_TRIES) {
          // Too many wrong PINs: remove the PIN and sign this session out. A password sign-in is needed.
          await admin.from("app_devices").update({ pin_hash: null, pin_salt: null, pin_length: null, failed_attempts: 0 }).eq("id", dev.id);
          await admin.auth.admin.signOut(jwt, "local").catch(() => null);
          return fail("Too many wrong PINs. Please sign in with your password.", { signed_out: true });
        }
        await admin.from("app_devices").update({ failed_attempts: tries }).eq("id", dev.id);
        const left = MAX_PIN_TRIES - tries;
        return fail(`Wrong PIN – ${left} ${left === 1 ? "try" : "tries"} left`, { tries_left: left });
      }

      case "unlock_passkey": {
        if (!dev.credential_id || b.credential_id !== dev.credential_id) return fail("That passkey isn't set up on this device");
        const count = await verifyAssertion(dev, b);
        await admin.from("app_devices").update({ sign_count: count, challenge: null }).eq("id", dev.id);
        return ok(await issue(uid, dev.id));
      }
    }

    // Changes below need the device to be unlocked
    if (!(await checkToken(b.token, uid, dev.id))) return fail("locked");

    if (action === "set_pin") {
      const pin = String(b.pin ?? "");
      if (!/^\d{4,6}$/.test(pin)) return fail("The PIN must be 4 to 6 digits");
      if (weakPin(pin)) return fail("That PIN is too easy to guess – please choose another");
      const salt = crypto.getRandomValues(new Uint8Array(16));
      await admin.from("app_devices").update({ pin_hash: b64u(await hashPin(pin, salt)), pin_salt: b64u(salt), pin_length: pin.length, failed_attempts: 0 }).eq("id", dev.id);
      return ok();
    }
    if (action === "remove_pin") {
      if (!dev.credential_id) return fail("Keep at least one way to unlock, or turn the lock off");
      await admin.from("app_devices").update({ pin_hash: null, pin_salt: null, pin_length: null }).eq("id", dev.id);
      return ok();
    }
    if (action === "add_passkey") {
      readClientData(b.client_data, "webauthn.create", dev.challenge, dev.challenge_expires);
      const alg = Number(b.alg);
      if (![-7, -257, -8].includes(alg) || typeof b.credential_id !== "string" || typeof b.public_key !== "string") return fail("This phone's passkey type isn't supported");
      await admin.from("app_devices").update({ credential_id: b.credential_id, public_key: b.public_key, alg, sign_count: 0, challenge: null }).eq("id", dev.id);
      return ok();
    }
    if (action === "remove_passkey") {
      if (!dev.pin_hash) return fail("Keep at least one way to unlock, or turn the lock off");
      await admin.from("app_devices").update({ credential_id: null, public_key: null, alg: null, sign_count: 0 }).eq("id", dev.id);
      return ok();
    }
    if (action === "remove") {
      await admin.from("app_devices").delete().eq("id", dev.id);
      return ok();
    }
    return fail("Unknown action");
  } catch (err) {
    console.error(err);
    return fail(err instanceof Error ? err.message : String(err));
  }
});
