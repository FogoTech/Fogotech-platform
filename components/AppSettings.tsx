"use client";

import { useCallback, useEffect, useState } from "react";
import {
  addPasskey, getChallenge, lockNow, lockStatus, removePasskey, removePin, setPin, turnOffLock, turnOnLock,
} from "@/app/actions/applock";
import { createPasskey, isStandalone, passkeyAvailable, unlockName } from "@/lib/passkey-client";
import { LOCK_AFTER_KEY } from "@/components/AppRuntime";

type Status = Awaited<ReturnType<typeof lockStatus>>;
type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function deviceLabel() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return "iPad";
  if (/Android/.test(ua)) return "Android phone";
  if (/Windows/.test(ua)) return "Windows PC";
  if (/Macintosh/.test(ua)) return "Mac";
  return "Browser";
}

// ---------------- Install ----------------
export function InstallGuide() {
  const [kind, setKind] = useState<"app" | "ios" | "android" | "desktop" | null>(null);
  const [canPrompt, setCanPrompt] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    if (isStandalone()) setKind("app");
    else if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) setKind("ios");
    else if (/Android/.test(ua)) setKind("android");
    else setKind("desktop");
    const check = () => setCanPrompt(!!(window as unknown as { __ftInstall?: Event }).__ftInstall);
    check();
    const t = setInterval(check, 1000);
    const installed = () => setDone(true);
    window.addEventListener("appinstalled", installed);
    return () => { clearInterval(t); window.removeEventListener("appinstalled", installed); };
  }, []);

  const install = async () => {
    const w = window as unknown as { __ftInstall?: BIP };
    if (!w.__ftInstall) return;
    await w.__ftInstall.prompt();
    const { outcome } = await w.__ftInstall.userChoice;
    if (outcome === "accepted") setDone(true);
    w.__ftInstall = undefined; setCanPrompt(false);
  };

  if (!kind) return null;
  return (
    <section className="card">
      <h2 className="text-lg font-semibold">The FogoTech app</h2>
      {kind === "app" ? (
        <p className="mt-2 text-sm text-brand-mute">✓ You&apos;re using the app. It opens straight to your dashboard and stays signed in.</p>
      ) : done ? (
        <p className="mt-2 text-sm text-brand-green">✓ Installed – open FogoTech from your home screen.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-brand-mute">Add the portal to your home screen. It opens full screen like an app, stays signed in, and can unlock with Face ID, fingerprint or a PIN.</p>
          {canPrompt && <button type="button" onClick={install} className="btn-primary mt-4">Install the app</button>}
          {kind === "ios" && (
            <ol className="mt-4 space-y-2 text-sm">
              <li><b>1.</b> Tap the <b>Share</b> button <ShareIcon /> (bottom of the screen in Safari, or in the address bar in Chrome)</li>
              <li><b>2.</b> Scroll down and tap <b>Add to Home Screen</b></li>
              <li><b>3.</b> Tap <b>Add</b>, then open <b>FogoTech</b> from your home screen</li>
            </ol>
          )}
          {kind === "android" && !canPrompt && (
            <ol className="mt-4 space-y-2 text-sm">
              <li><b>1.</b> Tap the <b>⋮</b> menu at the top right of Chrome</li>
              <li><b>2.</b> Tap <b>Install app</b> (or <b>Add to Home screen</b>)</li>
              <li><b>3.</b> Open <b>FogoTech</b> from your home screen</li>
            </ol>
          )}
          {kind === "desktop" && !canPrompt && (
            <p className="mt-3 text-sm">On a computer, use Chrome or Edge and click the install icon at the right of the address bar.</p>
          )}
        </>
      )}
    </section>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="inline h-4 w-4 align-[-2px] text-[#007aff]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1" />
    </svg>
  );
}

// ---------------- Lock ----------------
export function AppLockSettings({ user }: { user: { id: string; email: string; name: string } }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [canPasskey, setCanPasskey] = useState(false);
  const [method, setMethod] = useState("Face ID / fingerprint");
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pinForm, setPinForm] = useState(false);
  const [lockAfter, setLockAfter] = useState("5");

  const load = useCallback(async () => setStatus(await lockStatus()), []);
  useEffect(() => {
    load();
    passkeyAvailable().then(setCanPasskey);
    setMethod(unlockName());
    try { const v = localStorage.getItem(LOCK_AFTER_KEY); if (v !== null) setLockAfter(v); } catch { /* ignore */ }
  }, [load]);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, okText: string) => {
    setBusy(true); setMsg(null);
    try {
      const r = await fn();
      setMsg(r.ok ? { tone: "ok", text: okText } : { tone: "err", text: r.error || "That didn't work" });
      return r.ok;
    } catch (e) {
      const n = (e as Error)?.name;
      setMsg({ tone: "err", text: n === "NotAllowedError" || n === "AbortError" ? "Cancelled" : (e as Error)?.message || "That didn't work" });
      return false;
    } finally {
      setBusy(false);
      await load();
    }
  };

  const ensureOn = async () => {
    if (status?.on) return { ok: true };
    const r = await turnOnLock(deviceLabel());
    if (r.ok) try { sessionStorage.setItem("ft_alive", "1"); } catch { /* ignore */ }
    return r;
  };

  const setupPasskey = () => run(async () => {
    const wasOn = !!status?.on;
    const on = await ensureOn();
    if (!on.ok) return on;
    const c = await getChallenge();
    if (!c.ok) return c;
    try {
      const p = await createPasskey(String(c.challenge), { id: user.id, name: user.email, displayName: user.name || user.email });
      const r = await addPasskey(p);
      if (!r.ok && !wasOn) await turnOffLock();
      return r;
    } catch (e) {
      if (!wasOn) await turnOffLock(); // don't leave a lock with no way in
      throw e;
    }
  }, `${method} is set up. You can also add a PIN as a backup.`);

  const savePin = (pin: string) => run(async () => {
    const wasOn = !!status?.on;
    const on = await ensureOn();
    if (!on.ok) return on;
    const r = await setPin(pin);
    if (!r.ok && !wasOn) await turnOffLock();
    if (r.ok) setPinForm(false);
    return r;
  }, "PIN saved.");

  if (!status) return <section className="card text-sm text-brand-mute">Loading…</section>;

  return (
    <section className="card">
      <h2 className="text-lg font-semibold">Unlock</h2>
      <p className="mt-1 text-sm text-brand-mute">
        {status.on
          ? "The app is locked when you leave it, so only you can open it. This setting is for this phone only."
          : `Stay signed in, but lock the app so only you can open it – with ${canPasskey ? `${method} (your phone's own unlock)` : "your phone's unlock"} or a PIN.`}
      </p>
      {msg && <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${msg.tone === "ok" ? "bg-brand-green-light text-brand-green-dark" : "bg-red-50 text-red-800"}`}>{msg.text}</p>}

      <div className="mt-4 divide-y divide-brand-line rounded-xl border border-brand-line">
        <Row title={method} sub={canPasskey ? (status.on && status.hasPasskey ? "On" : "Uses your phone's own Face ID, fingerprint or screen lock") : "Not available in this browser"}>
          {status.on && status.hasPasskey
            ? <button type="button" disabled={busy} onClick={() => run(removePasskey, `${method} removed.`)} className="btn-secondary px-3 py-1.5 text-sm">Remove</button>
            : canPasskey && <button type="button" disabled={busy} onClick={setupPasskey} className="btn-primary px-3 py-1.5 text-sm">{status.on ? "Add" : "Turn on"}</button>}
        </Row>
        <Row title="PIN" sub={status.on && status.hasPin ? `On – ${status.pinLength} digits` : "4 to 6 digits, as a backup or on its own"}>
          <div className="flex gap-2">
            {status.on && status.hasPin && status.hasPasskey && (
              <button type="button" disabled={busy} onClick={() => run(removePin, "PIN removed.")} className="btn-secondary px-3 py-1.5 text-sm">Remove</button>
            )}
            <button type="button" disabled={busy} onClick={() => setPinForm((v) => !v)} className={`${status.on && status.hasPin ? "btn-secondary" : "btn-primary"} px-3 py-1.5 text-sm`}>
              {status.on && status.hasPin ? "Change" : status.on ? "Add" : "Use a PIN"}
            </button>
          </div>
        </Row>
        {pinForm && <PinForm busy={busy} onSave={savePin} onCancel={() => setPinForm(false)} />}
        {status.on && (
          <Row title="Lock after leaving the app" sub="How long it can be in the background before it locks">
            <select className="input w-auto py-1.5" value={lockAfter} onChange={(e) => { setLockAfter(e.target.value); try { localStorage.setItem(LOCK_AFTER_KEY, e.target.value); } catch { /* ignore */ } }}>
              <option value="0">Straight away</option>
              <option value="1">1 minute</option>
              <option value="5">5 minutes</option>
              <option value="15">15 minutes</option>
            </select>
          </Row>
        )}
      </div>

      {status.on && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => lockNow().then(() => location.replace("/unlock?next=/account/app"))} className="btn-secondary">Lock now</button>
          <button type="button" disabled={busy} onClick={() => { if (confirmOff()) run(turnOffLock, "App lock turned off on this phone."); }} className="btn-secondary text-red-700">Turn off app lock</button>
        </div>
      )}
      <p className="mt-4 text-xs text-brand-mute">5 wrong PINs signs you out and you&apos;ll need your password. Your fingerprint or face never leaves your phone.</p>
    </section>
  );
}

// a small in-page confirm instead of a browser dialog
let offArmed = 0;
function confirmOff() {
  if (Date.now() - offArmed < 4000) return true;
  offArmed = Date.now();
  const b = document.activeElement as HTMLButtonElement | null;
  if (b) { const t = b.textContent; b.textContent = "Tap again to turn off"; setTimeout(() => { b.textContent = t; }, 4000); }
  return false;
}

function Row({ title, sub, children }: { title: string; sub: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <div className="font-medium">{title}</div>
        <div className="text-xs text-brand-mute">{sub}</div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function PinForm({ busy, onSave, onCancel }: { busy: boolean; onSave: (pin: string) => Promise<boolean>; onCancel: () => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [err, setErr] = useState("");
  const clean = (v: string) => v.replace(/\D/g, "").slice(0, 6);
  const save = () => {
    if (!/^\d{4,6}$/.test(a)) return setErr("Use 4 to 6 digits");
    if (a !== b) return setErr("The two PINs don't match");
    setErr("");
    onSave(a).then((ok) => { if (!ok) { setA(""); setB(""); } });
  };
  return (
    <div className="space-y-3 bg-brand-bg px-4 py-4">
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">New PIN</label><input className="input text-center text-lg tracking-[0.4em]" type="password" inputMode="numeric" autoComplete="off" value={a} onChange={(e) => setA(clean(e.target.value))} /></div>
        <div><label className="label">Type it again</label><input className="input text-center text-lg tracking-[0.4em]" type="password" inputMode="numeric" autoComplete="off" value={b} onChange={(e) => setB(clean(e.target.value))} /></div>
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={save} className="btn-primary">{busy ? "Saving…" : "Save PIN"}</button>
        <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
      </div>
    </div>
  );
}
