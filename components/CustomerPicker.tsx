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

/** Customer dropdown with a "+ New customer" pop-up; the new customer is selected straight away. */
export function CustomerPicker({ customers, name = "customer_id" }: { customers: C[]; name?: string }) {
  const [list, setList] = useState<C[]>(customers);
  const [value, setValue] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action] = useActionState<QuickCustomerResult, FormData>(quickAddCustomerSafe, null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (state?.ok) {
      setList((l) => (l.some((c) => c.id === state.id) ? l : [...l, { id: state.id, name: state.name }].sort((a, b) => a.name.localeCompare(b.name))));
      setValue(state.id);
      dialog.current?.close();
    }
  }, [state]);

  return (
    <div className="min-w-0 flex-1">
      <select className="input w-full" name={name} required value={value} onChange={(e) => setValue(e.target.value)}>
        <option value="" disabled>Choose customer…</option>
        {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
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
          <div className="sm:col-span-2"><label className="label">Customer / company name</label><input className="input" name="name" required autoFocus /></div>
          <div><label className="label">Email</label><input className="input" name="email" type="email" /></div>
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
