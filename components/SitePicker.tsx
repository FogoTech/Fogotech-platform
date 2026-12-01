"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { Modal } from "@/components/Modal";
import { quickAddSite, type QuickSiteResult } from "@/app/actions/customers";
import { AddressFinder } from "@/components/AddressFinder";
import { safeAction } from "@/lib/safe-action";

const quickAddSiteSafe = safeAction(quickAddSite);

type S = { id: string; name: string; postcode: string | null };

function Save() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Adding…" : "Add site"}</button>;
}

/** Site dropdown for one customer, with a "+ New site" pop-up that selects the new site. */
export function SitePicker({ customerId, sites, defaultValue, name = "site_id" }: { customerId: string; sites: S[]; defaultValue: string; name?: string }) {
  const [list, setList] = useState<S[]>(sites);
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<QuickSiteResult, FormData>(quickAddSiteSafe, null);

  useEffect(() => {
    if (state?.ok) {
      setList((l) => (l.some((s) => s.id === state.id) ? l : [...l, { id: state.id, name: state.name, postcode: state.postcode }]));
      setValue(state.id);
      setOpen(false);
    }
  }, [state]);

  return (
    <div>
      <select className="input" name={name} value={value} onChange={(e) => setValue(e.target.value)}>
        <option value="">No site</option>
        {list.map((s) => <option key={s.id} value={s.id}>{s.name}{s.postcode ? ` (${s.postcode})` : ""}</option>)}
      </select>
      <button type="button" className="mt-1 text-sm font-semibold text-brand-green underline" onClick={() => setOpen(true)}>+ New site</button>
      <Modal open={open} onClose={() => setOpen(false)} title="New site">
        <form action={action} className="grid gap-3 p-5 sm:grid-cols-2">
          <input type="hidden" name="customer_id" value={customerId} />
          {state && !state.ok && <div className="rounded bg-red-50 p-2 text-sm text-red-700 sm:col-span-2">{state.error}</div>}
          <div className="sm:col-span-2"><label className="label">Site name</label><input className="input" name="name" placeholder="e.g. Head office, Snakifry, 20 Bradshaw" autoFocus /></div>
          <AddressFinder className="sm:col-span-2" fields={{ line1: "address_line1", line2: "address_line2", town: "town", postcode: "postcode", name: "name" }} />
          <div className="sm:col-span-2"><label className="label">Address</label><input className="input" name="address_line1" placeholder="Address line 1" /></div>
          <div className="sm:col-span-2"><input className="input" name="address_line2" placeholder="Address line 2 (optional)" /></div>
          <div><label className="label">Town</label><input className="input" name="town" /></div>
          <div><label className="label">Postcode</label><input className="input" name="postcode" /></div>
          <div className="sm:col-span-2"><label className="label">Access notes (optional)</label><input className="input" name="access_notes" placeholder="e.g. Keys at reception" /></div>
          <div className="flex gap-2 sm:col-span-2"><Save /><button type="button" className="btn-outline" onClick={() => setOpen(false)}>Cancel</button></div>
        </form>
      </Modal>
    </div>
  );
}
