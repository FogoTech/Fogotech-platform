"use client";

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState } from "react";
import { forgetDevice, getChallenge, lockStatus, unlockAfterSignIn, unlockWithPasskey, unlockWithPin } from "@/app/actions/applock";
import { signWithPasskey, unlockName } from "@/lib/passkey-client";

type Status = Awaited<ReturnType<typeof lockStatus>>;

function go(next: string) {
  try { sessionStorage.setItem("ft_alive", "1"); } catch { /* ignore */ }
  location.replace(next);
}

export function UnlockScreen({ name, next }: { name: string; next: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [method, setMethod] = useState("Face ID / fingerprint");
  const tried = useRef(false);

  const passkey = useCallback(async (s: Status) => {
    if (!s.on || !s.credentialId) return;
    setError(""); setBusy(true);
    try {
      const c = await getChallenge();
      if (!c.ok) throw new Error(c.error || "Please try again");
      const a = await signWithPasskey(String(c.challenge), s.credentialId);
      const r = await unlockWithPasskey(a);
      if (r.ok) return go(next);
      setError(r.error || "That didn't work – please try again");
    } catch (e) {
      const n = (e as Error)?.name;
      if (n !== "NotAllowedError" && n !== "AbortError") setError((e as Error)?.message || "That didn't work");
    } finally {
      setBusy(false);
    }
  }, [next]);

  useEffect(() => {
    setMethod(unlockName());
    (async () => {
      // Just signed in with a password (or the lock isn't on here any more) → straight in
      if ((await unlockAfterSignIn()).ok) return go(next);
      const s = await lockStatus();
      if (!s.on) {
        if ((await forgetDevice()).ok) return go(next);
        setError("Couldn't check the app lock – please try again");
        return;
      }
      if (!s.hasPin && !s.hasPasskey) {
        if ((await forgetDevice()).ok) return go(next);
      }
      setStatus(s);
      if (s.hasPasskey && !tried.current) { tried.current = true; passkey(s); }
    })();
  }, [next, passkey]);

  const submitPin = useCallback(async (value: string) => {
    setBusy(true); setError("");
    const r = await unlockWithPin(value);
    if (r.ok) return go(next);
    setBusy(false); setPin(""); setShake(true); setTimeout(() => setShake(false), 450);
    if (r.signed_out) { location.replace(`/login?error=${encodeURIComponent(r.error || "Please sign in again")}`); return; }
    setError(r.error || "Wrong PIN");
  }, [next]);

  const press = (d: string) => {
    if (busy || !status?.on) return;
    const len = status.pinLength || 6;
    const v = (pin + d).slice(0, len);
    setPin(v);
    if (v.length === len) submitPin(v);
  };

  const len = status?.on ? status.pinLength || 6 : 4;

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-between bg-brand-bg px-6"
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 40px)", paddingBottom: "calc(env(safe-area-inset-bottom) + 24px)" }}>
      <div className="flex flex-col items-center text-center">
        <img src="/brand/emblem.png" alt="" className="h-20 w-auto" />
        <h1 className="mt-5 text-xl font-bold">Welcome back{name ? `, ${name.split(" ")[0]}` : ""}</h1>
        <p className="mt-1 text-sm text-brand-mute">{!status ? "Checking…" : status.on && status.hasPin ? "Enter your PIN to unlock" : `Unlock with ${method}`}</p>
      </div>

      {status?.on && (
        <div className="w-full max-w-xs">
          {status.hasPin && (
            <>
              <div className={`mb-2 flex justify-center gap-3 ${shake ? "animate-[shake_0.4s]" : ""}`}>
                {Array.from({ length: len }).map((_, i) => (
                  <span key={i} className={`h-3.5 w-3.5 rounded-full border-2 border-brand-green ${i < pin.length ? "bg-brand-green" : ""}`} />
                ))}
              </div>
              <p className="mb-4 h-5 text-center text-sm text-red-700">{error}</p>
              <div className="grid grid-cols-3 gap-4">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                  <button key={d} type="button" onClick={() => press(d)} disabled={busy}
                    className="mx-auto h-[72px] w-[72px] rounded-full bg-white text-2xl font-medium shadow-sm ring-1 ring-brand-line active:bg-brand-green-light">{d}</button>
                ))}
                {status.hasPasskey ? (
                  <button type="button" onClick={() => passkey(status)} disabled={busy} aria-label={`Use ${method}`}
                    className="mx-auto flex h-[72px] w-[72px] items-center justify-center rounded-full text-brand-green active:bg-brand-green-light">
                    <FaceIcon />
                  </button>
                ) : <span />}
                <button type="button" onClick={() => press("0")} disabled={busy}
                  className="mx-auto h-[72px] w-[72px] rounded-full bg-white text-2xl font-medium shadow-sm ring-1 ring-brand-line active:bg-brand-green-light">0</button>
                <button type="button" onClick={() => setPin((p) => p.slice(0, -1))} disabled={busy || !pin}
                  className="mx-auto h-[72px] w-[72px] rounded-full text-sm text-brand-mute disabled:opacity-40">Delete</button>
              </div>
            </>
          )}
          {!status.hasPin && (
            <>
              <p className="mb-4 h-5 text-center text-sm text-red-700">{error}</p>
              <button type="button" onClick={() => passkey(status)} disabled={busy}
                className="btn-primary flex w-full items-center justify-center gap-2 py-3.5 text-base">
                <FaceIcon small /> {busy ? "Waiting…" : `Unlock with ${method}`}
              </button>
            </>
          )}
        </div>
      )}
      {!status && error && <p className="text-sm text-red-700">{error}</p>}

      <form action="/auth/signout" method="post" className="text-center">
        <button className="text-sm text-brand-mute underline">Forgot your PIN? Sign in with your password</button>
      </form>
      <style>{`@keyframes shake{0%,100%{transform:translateX(0)}20%,60%{transform:translateX(-8px)}40%,80%{transform:translateX(8px)}}`}</style>
    </div>
  );
}

function FaceIcon({ small }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={small ? "h-5 w-5" : "h-9 w-9"} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
      <path d="M9 9.5v1M15 9.5v1M12 9.5v3.5h-1M9.5 15.5a3.5 3.5 0 0 0 5 0" />
    </svg>
  );
}
