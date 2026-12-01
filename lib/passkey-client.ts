// Browser side of passkeys (Face ID / fingerprint / phone screen lock). Client components only.

const b64u = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t + "===".slice((t.length + 3) % 4)), (c) => c.charCodeAt(0));
};

export async function passkeyAvailable() {
  try {
    return typeof window !== "undefined" && !!window.PublicKeyCredential &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** Plain-English name for the phone's unlock method. */
export function unlockName() {
  if (typeof navigator === "undefined") return "Face ID / fingerprint";
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "Face ID / Touch ID";
  if (/Android/.test(ua)) return "Fingerprint / face unlock";
  if (/Windows/.test(ua)) return "Windows Hello";
  if (/Macintosh/.test(ua)) return "Touch ID";
  return "Face ID / fingerprint";
}

export async function createPasskey(challenge: string, user: { id: string; name: string; displayName: string }) {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: unb64u(challenge),
      rp: { name: "FogoTech", id: location.hostname },
      user: { id: new TextEncoder().encode(user.id), name: user.name, displayName: user.displayName },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }, { type: "public-key", alg: -8 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
      attestation: "none",
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("Cancelled");
  const r = cred.response as AuthenticatorAttestationResponse;
  const spki = r.getPublicKey?.();
  if (!spki) throw new Error("This browser can't set up a passkey here – please update it or use a PIN");
  return {
    credential_id: b64u(cred.rawId),
    public_key: b64u(spki),
    alg: r.getPublicKeyAlgorithm(),
    client_data: b64u(r.clientDataJSON),
  };
}

export async function signWithPasskey(challenge: string, credentialId: string) {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: unb64u(challenge),
      rpId: location.hostname,
      allowCredentials: [{ type: "public-key", id: unb64u(credentialId), transports: ["internal", "hybrid"] }],
      userVerification: "required",
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("Cancelled");
  const r = cred.response as AuthenticatorAssertionResponse;
  return {
    credential_id: b64u(cred.rawId),
    client_data: b64u(r.clientDataJSON),
    auth_data: b64u(r.authenticatorData),
    signature: b64u(r.signature),
  };
}

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
