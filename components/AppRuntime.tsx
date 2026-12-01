"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { lockNow, refreshUnlock } from "@/app/actions/applock";
import { isStandalone } from "@/lib/passkey-client";

export const LOCK_AFTER_KEY = "ft_lock_after"; // minutes; 0 = as soon as you leave the app

function toUnlock() {
  const next = location.pathname + location.search;
  lockNow().finally(() => location.replace(`/unlock?next=${encodeURIComponent(next)}`));
}

/** Runs in every portal page: offline support, the app lock timer and the install / set-up prompts. */
export function AppRuntime({ lockOn }: { lockOn: boolean }) {
  const path = usePathname();
  const [banner, setBanner] = useState<"install" | "lock" | null>(null);
  const [update, setUpdate] = useState(false);

  // A new version went live while this screen was open → offer a refresh
  useEffect(() => {
    const mine = process.env.NEXT_PUBLIC_BUILD_ID;
    if (!mine || mine === "dev") return;
    const check = () => fetch("/api/version", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (j.v && j.v !== "dev" && j.v !== mine) setUpdate(true); }).catch(() => null);
    const onVis = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(check, 5 * 60_000);
    check();
    return () => { document.removeEventListener("visibilitychange", onVis); clearInterval(t); };
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => null);
    // Android/desktop Chrome: keep the install prompt for the "Install app" button
    const keep = (e: Event) => { e.preventDefault(); (window as unknown as { __ftInstall?: Event }).__ftInstall = e; };
    window.addEventListener("beforeinstallprompt", keep);
    return () => window.removeEventListener("beforeinstallprompt", keep);
  }, []);

  // Lock again after the app has been in the background, and keep it unlocked while in use
  useEffect(() => {
    if (!lockOn) return;
    const standalone = isStandalone();
    let alive = false;
    try { alive = sessionStorage.getItem("ft_alive") === "1"; } catch { /* ignore */ }
    if (standalone && !alive) return toUnlock(); // app was closed and reopened
    let hiddenAt = 0;
    const minutes = () => { const v = Number(localStorage.getItem(LOCK_AFTER_KEY)); return Number.isFinite(v) && localStorage.getItem(LOCK_AFTER_KEY) !== null ? v : 5; };
    const onVis = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt >= minutes() * 60_000) toUnlock();
      else refreshUnlock().then((r) => { if (!r.ok) toUnlock(); }).catch(toUnlock);
    };
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(() => {
      if (document.visibilityState === "visible") refreshUnlock().then((r) => { if (!r.ok) toUnlock(); }).catch(toUnlock);
    }, 8 * 60_000);
    return () => { document.removeEventListener("visibilitychange", onVis); clearInterval(t); };
  }, [lockOn]);

  // Gentle prompts: install the app on a phone, then turn on the lock inside the app
  useEffect(() => {
    if (path.startsWith("/account/app")) return setBanner(null);
    const phone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const seen = (k: string) => { try { return localStorage.getItem(k) === "1"; } catch { return true; } };
    if (isStandalone()) setBanner(!lockOn && !seen("ft_hide_lock_tip") ? "lock" : null);
    else setBanner(phone && !seen("ft_hide_install_tip") ? "install" : null);
  }, [path, lockOn]);

  if (update) {
    return (
      <div className="fixed inset-x-3 z-[60] rounded-xl border border-brand-green bg-white p-3 shadow-lg md:inset-x-auto md:right-6 md:w-96"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 72px)" }}>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-semibold">New version ready</div>
            <div className="text-brand-mute">Save what you&apos;re doing, then refresh.</div>
          </div>
          <button type="button" onClick={() => location.reload()} className="btn-primary px-3 py-1.5 text-sm">Refresh</button>
        </div>
      </div>
    );
  }
  if (!banner) return null;
  const hide = () => {
    try { localStorage.setItem(banner === "install" ? "ft_hide_install_tip" : "ft_hide_lock_tip", "1"); } catch { /* ignore */ }
    setBanner(null);
  };
  return (
    <div className="fixed inset-x-3 z-40 rounded-xl border border-brand-line bg-white p-3 shadow-lg md:hidden"
      style={{ bottom: "calc(env(safe-area-inset-bottom) + 72px)" }}>
      <div className="flex items-center gap-3">
        <img src="/app/icon-192.png" alt="" className="h-10 w-10 rounded-lg ring-1 ring-brand-line" />
        <div className="min-w-0 flex-1 text-sm">
          {banner === "install" ? (
            <><div className="font-semibold">Get the FogoTech app</div><div className="text-brand-mute">Add it to your home screen</div></>
          ) : (
            <><div className="font-semibold">Quick unlock</div><div className="text-brand-mute">Use Face ID, fingerprint or a PIN</div></>
          )}
        </div>
        <Link href="/account/app" className="btn-primary px-3 py-1.5 text-sm">{banner === "install" ? "How" : "Set up"}</Link>
        <button type="button" onClick={hide} aria-label="Not now" className="px-1 text-lg text-brand-mute">×</button>
      </div>
    </div>
  );
}
