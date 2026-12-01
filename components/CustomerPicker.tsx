"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createPortal, useFormStatus } from "react-dom";
import { quickAddCustomer, type QuickCustomerResult } from "@/app/actions/customers";
import { AddressFinder } from "@/components/AddressFinder";
import { safeAction } from "@/lib/safe-action";

const quickAddCustomerSafe = safeAction(quickAddCustomer);

type C = { id: string; name: string };

function SaveButton() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Adding…" : "Add customer"}</button>;
}

/** Type-to-search customer box with a "+ New customer" pop-up; the new customer is selected straight away. */
export function CustomerPicker({ customers, name = "customer_id", defaultValue = "", onChange, required = true }: {
  customers: C[]; name?: string; defaultValue?: string; required?: boolean;
  onChange?: (id: string, newSite?: { id: string; name: string; postcode: string | null } | null) => void;
}) {
  const [list, setList] = useState<C[]>(customers);
  const [value, setValue] = useState(defaultValue);
  const [query, setQuery] = useState(() => customers.find((c) => c.id === defaultValue)?.name ?? "");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action] = useActionState<QuickCustomerResult, FormData>(quickAddCustomerSafe, null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const choose = (c: C, newSite?: { id: string; name: string; postcode: string | null } | null) => {
    setValue(c.id); setQuery(c.name); setOpen(false); onChange?.(c.id, newSite);
  };
  useEffect(() => {
    if (state?.ok) {
      const c = { id: state.id, name: state.name };
      setList((l) => (l.some((x) => x.id === c.id) ? l : [...l, c].sort((a, b) => a.name.localeCompare(b.name))));
      choose(c, state.site ?? null);
      dialog.current?.close();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  // Names starting with what's typed first, then any word starting with it, then anywhere
  const q = query.trim().toLowerCase();
  const selectedName = list.find((c) => c.id === value)?.name;
  const matches = !q || q === selectedName?.toLowerCase() ? list : list
    .map((c) => {
      const n = c.name.toLowerCase();
      const rank = n.startsWith(q) ? 0 : n.split(/[\s(.,/&-]+/).some((w) => w.startsWith(q)) ? 1 : n.includes(q) ? 2 : 9;
      return { c, rank };
    })
    .filter((x) => x.rank < 9).sort((a, b) => a.rank - b.rank || a.c.name.localeCompare(b.c.name)).map((x) => x.c);
  const shown = matches.slice(0, 60);

  return (
    <div className="min-w-0 flex-1">
      <div ref={box} className="relative">
        <input type="hidden" name={name} value={value} />
        <input
          className="input w-full pr-9" type="text" autoComplete="off" enterKeyHint="search" placeholder="Type to search customers…"
          value={query} required={required && !value}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setHi(0); if (value) { setValue(""); onChange?.(""); } }}
          onFocus={(e) => { setOpen(true); e.currentTarget.select(); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, shown.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            if (e.key === "Enter" && open && shown[hi]) { e.preventDefault(); choose(shown[hi]); }
            if (e.key === "Escape") setOpen(false);
          }}
        />
        <button type="button" tabIndex={-1} aria-label="Show all customers" onClick={() => { setOpen((o) => !o); if (value) setQuery(""); }}
          className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-brand-mute">▾</button>
        {open && (
          <ul className="absolute z-40 mt-1 max-h-[50vh] w-full overflow-y-auto rounded-xl border border-brand-line bg-white shadow-lg">
            {shown.map((c, i) => (
              <li key={c.id}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(c)}
                  className={`block w-full px-3 py-2.5 text-left text-sm ${i === hi ? "bg-brand-green-light" : ""} ${c.id === value ? "font-semibold text-brand-green" : ""}`}>
                  {c.name}
                </button>
              </li>
            ))}
            {!shown.length && <li className="px-3 py-2.5 text-sm text-brand-mute">No customer called &quot;{query}&quot;</li>}
            {matches.length > shown.length && <li className="px-3 py-1.5 text-xs text-brand-mute">Keep typing to narrow it down…</li>}
            <li className="border-t border-brand-line">
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); dialog.current?.showModal(); }}
                className="block w-full px-3 py-2.5 text-left text-sm font-semibold text-brand-green">+ New customer{q && !shown.length ? ` "${query}"` : ""}</button>
            </li>
          </ul>
        )}
      </div>
      <button type="button" className="mt-1 text-sm font-semibold text-brand-green underline" onClick={() => dialog.current?.showModal()}>
        + New customer
      </button>

      {mounted && createPortal(<dialog ref={dialog} className="m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] overflow-auto rounded-xl border border-brand-line p-0 shadow-xl backdrop:bg-black/40">
        {/* Rendered outside the page's form (a form can't sit inside another form) */}
        <form action={action} className="grid gap-3 p-5 sm:grid-cols-2">
          <div className="flex items-center justify-between sm:col-span-2">
            <h2 className="text-lg font-semibold">New customer</h2>
            <button type="button" className="text-2xl leading-none text-brand-mute" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
          </div>
          {state && !state.ok && <div className="rounded bg-red-50 p-2 text-sm text-red-700 sm:col-span-2">{state.error}</div>}
          <div className="sm:col-span-2"><label className="label">Customer / company name</label><input className="input" name="name" required autoFocus defaultValue={value ? "" : query} key={query} /></div>
          <div><label className="label">Main email <span className="font-normal text-brand-mute">(reports)</span></label><input className="input" name="email" type="email" /></div>
          <div><label className="label">Accounts email <span className="font-normal text-brand-mute">(invoices)</span></label><input className="input" name="accounts_email" type="email" placeholder="Blank = same" /></div>
          <div><label className="label">Phone</label><input className="input" name="phone" type="tel" /></div>
          <AddressFinder className="sm:col-span-2" fields={{ line1: "billing_address_line1", line2: "billing_address_line2", town: "billing_town", postcode: "billing_postcode" }} />
          <div className="sm:col-span-2"><label className="label">Address</label><input className="input" name="billing_address_line1" placeholder="Address line 1" /></div>
          <div className="sm:col-span-2"><input className="input" name="billing_address_line2" placeholder="Address line 2 (optional)" /></div>
          <div><label className="label">Town</label><input className="input" name="billing_town" /></div>
          <div><label className="label">Postcode</label><input className="input" name="billing_postcode" /></div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="site_same" defaultChecked className="h-5 w-5 accent-brand-green" /> Also add this address as their site
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <SaveButton />
            <button type="button" className="btn-outline" onClick={() => dialog.current?.close()}>Cancel</button>
          </div>
        </form>
      </dialog>, document.body)}
    </div>
  );
}
