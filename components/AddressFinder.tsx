"use client";

import { useEffect, useRef, useState } from "react";

type Fields = { line1: string; line2?: string; town?: string; postcode?: string; name?: string };
type Suggestion = { id: string; main: string; secondary: string; business: boolean };

const newSession = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));

/** "Start typing an address" box that fills the form's address fields. Hidden if address search isn't set up. */
export function AddressFinder({ fields, className = "" }: { fields: Fields; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState("");
  const [list, setList] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [off, setOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const session = useRef(newSession());

  useEffect(() => {
    if (q.trim().length < 3) { setList([]); return; }
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/address?q=${encodeURIComponent(q)}&session=${session.current}`, { signal: ctl.signal });
        if (r.status === 503) { setOff(true); return; }
        const j = await r.json();
        setList(j.suggestions ?? []); setOpen(true);
      } catch { /* typing on */ }
    }, 250);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = async (s: Suggestion) => {
    setOpen(false); setBusy(true); setNote("");
    try {
      const r = await fetch(`/api/address?id=${encodeURIComponent(s.id)}&session=${session.current}`);
      const a = await r.json();
      if (!r.ok) throw new Error(a.error);
      const form = box.current?.closest("form");
      const set = (name: string | undefined, value: string, onlyIfEmpty = false) => {
        if (!name || !form) return;
        const el = form.elements.namedItem(name) as HTMLInputElement | null;
        if (!el || (onlyIfEmpty && el.value.trim())) return;
        el.value = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set(fields.line1, a.line1 || (s.business ? s.main : ""));
      set(fields.line2, a.line2 ?? "");
      set(fields.town, a.town ?? "");
      set(fields.postcode, a.postcode ?? "");
      set(fields.name, s.business ? s.main : a.line1, true);
      setQ(""); setNote(`✓ Filled in: ${[a.line1, a.town, a.postcode].filter(Boolean).join(", ")}`);
    } catch {
      setNote("Couldn't get that address – please type it in below.");
    } finally {
      setBusy(false);
      session.current = newSession(); // one search + one pick = one session
    }
  };

  if (off) return null;
  return (
    <div ref={box} className={`relative ${className}`}>
      <label className="label">Find the address</label>
      <input
        className="input" type="search" inputMode="search" autoComplete="off" enterKeyHint="search"
        placeholder="Start typing an address, postcode or business…" value={q}
        onChange={(e) => setQ(e.target.value)} onFocus={() => list.length && setOpen(true)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (list[0]) pick(list[0]); } }}
      />
      {open && list.length > 0 && (
        <ul className="absolute z-50 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-brand-line bg-white shadow-lg">
          {list.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => pick(s)} className="block w-full px-3 py-2.5 text-left hover:bg-brand-green-light">
                <div className="text-sm font-medium">{s.business ? "🏢 " : "📍 "}{s.main}</div>
                {s.secondary && <div className="text-xs text-brand-mute">{s.secondary}</div>}
              </button>
            </li>
          ))}
          <li className="px-3 py-1.5 text-right text-[10px] text-brand-mute">powered by Google</li>
        </ul>
      )}
      <p className="mt-1 text-xs text-brand-mute">{busy ? "Getting the address…" : note || "Pick from the list to fill in the address, or type it below."}</p>
    </div>
  );
}
