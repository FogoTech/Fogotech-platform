"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { autoArrive, autoLeave, todaysSites, undoArrive, type TodaySite } from "@/app/actions/autoclock";

const OFF_KEY = "ft_autoclock";
const ARRIVE_M = 200;   // within this of the site's postcode = arrived
const AWAY_M = 800;     // further than this while clocked in = probably left

function metres(aLat: number, aLng: number, bLat: number, bLng: number) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const here = () => new Promise<GeolocationPosition>((ok, no) =>
  navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 }));

type Toast = { kind: "arrived"; site: TodaySite; visitId: string; at: string } | { kind: "away"; site: TodaySite };

/** Clocks you in when you open the app at a site you're booked at today. */
export function AutoClock({ base }: { base: "/office" | "/engineer" }) {
  const router = useRouter();
  const [toast, setToast] = useState<Toast | null>(null);
  const busy = useRef(false);
  const cache = useRef<{ at: number; sites: TodaySite[] } | null>(null);

  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    const check = async () => {
      if (busy.current || document.visibilityState !== "visible" || store.get(OFF_KEY) === "off") return;
      busy.current = true;
      try {
        if (!cache.current || Date.now() - cache.current.at > 3 * 60_000) cache.current = { at: Date.now(), sites: await todaysSites() };
        const sites = cache.current.sites.filter((s) => s.lat != null && s.lng != null);
        if (!sites.length) return;
        const pos = await here();
        const { latitude, longitude, accuracy } = pos.coords;
        if (accuracy > 300) return; // too rough to judge
        const d = (s: TodaySite) => metres(latitude, longitude, s.lat!, s.lng!);
        // Arrived?
        const target = sites.filter((s) => !s.clocked_in && !s.arrived_today && d(s) <= ARRIVE_M + Math.min(accuracy, 100))
          .sort((a, b) => d(a) - d(b))[0];
        const key = target && `ft_auto_${target.job_id}_${today()}`;
        if (target && !store.get(key!) && !sites.some((s) => s.clocked_in)) {
          store.set(key!, "1");
          const r = await autoArrive(target.job_id);
          if (r.ok) {
            cache.current = null;
            setToast({ kind: "arrived", site: target, visitId: r.visitId, at: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }) });
            router.refresh();
          }
          return;
        }
        // Clocked in but far away?
        const on = sites.find((s) => s.clocked_in);
        if (on && d(on) > AWAY_M && store.get(`ft_away_${on.job_id}_${today()}`) !== "1") setToast({ kind: "away", site: on });
      } catch { /* no permission / no signal / app updated – try later */ } finally { busy.current = false; }
    };
    check();
    const onVis = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(check, 60_000);
    return () => { document.removeEventListener("visibilitychange", onVis); clearInterval(t); };
  }, [router]);

  if (!toast) return null;
  const job = `${base}/jobs/${toast.site.job_id}#visits`;
  return (
    <div className="fixed inset-x-3 bottom-24 z-50 rounded-xl border border-brand-green bg-white p-3 text-sm shadow-lg md:bottom-6 md:left-auto md:right-6 md:w-96">
      {toast.kind === "arrived" ? (
        <>
          <div className="font-semibold text-brand-green">📍 Clocked in at {toast.site.site_name} – {toast.at}</div>
          <div className="text-brand-mute">{toast.site.job_number} {toast.site.title}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link href={job} onClick={() => setToast(null)} className="btn-primary px-3 py-1.5">Open job</Link>
            <button className="btn-secondary px-3 py-1.5" onClick={async () => { await undoArrive(toast.visitId).catch(() => null); cache.current = null; setToast(null); router.refresh(); }}>Undo</button>
            <button className="ml-auto text-brand-mute" onClick={() => setToast(null)}>OK</button>
          </div>
        </>
      ) : (
        <>
          <div className="font-semibold">Have you left {toast.site.site_name}?</div>
          <div className="text-brand-mute">You&apos;re still clocked in on {toast.site.job_number}.</div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn-gold px-3 py-1.5" onClick={async () => { await autoLeave(toast.site.job_id).catch(() => null); cache.current = null; setToast(null); router.refresh(); }}>Record leaving now</button>
            <Link href={job} onClick={() => setToast(null)} className="btn-secondary px-3 py-1.5">Fix the time</Link>
            <button className="ml-auto text-brand-mute" onClick={() => { store.set(`ft_away_${toast.site.job_id}_${today()}`, "1"); setToast(null); }}>Still here</button>
          </div>
        </>
      )}
    </div>
  );
}

/** On/off switch for App settings. */
export function AutoClockSetting() {
  const [on, setOn] = useState(true);
  const [perm, setPerm] = useState<string>("");
  useEffect(() => {
    setOn(store.get(OFF_KEY) !== "off");
    navigator.permissions?.query({ name: "geolocation" as PermissionName }).then((p) => setPerm(p.state)).catch(() => {});
  }, []);
  const toggle = async () => {
    const next = !on;
    store.set(OFF_KEY, next ? "on" : "off");
    setOn(next);
    if (next) here().then(() => setPerm("granted")).catch(() => setPerm("denied"));
  };
  return (
    <div className="card space-y-2 text-sm">
      <div className="text-lg font-semibold">Clock in automatically</div>
      <p className="text-brand-mute">When you open the app at a site you&apos;re booked at today, it records your arrival. If you open it well away from the site while still clocked in, it asks whether you&apos;ve left.</p>
      <label className="flex items-center gap-2"><input type="checkbox" checked={on} onChange={toggle} /> Clock me in when I get to a site</label>
      {on && perm === "denied" && <p className="text-red-700">Location is blocked for this app. Allow it in your phone&apos;s settings (Apps → Chrome / FogoTech → Permissions → Location) for this to work.</p>}
    </div>
  );
}
