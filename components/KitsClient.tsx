"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormStatus } from "react-dom";
import { Modal } from "@/components/Modal";
import { InvoiceLines, type PriceItem } from "@/components/InvoiceLines";
import type { Pricing } from "@/components/ItemForm";
import type { Kit, Rate } from "@/lib/catalog";
import { saveKit, type SaveKitResult } from "@/app/actions/items";
import { safeAction } from "@/lib/safe-action";

const saveKitSafe = safeAction(saveKit);

const gbp = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Save() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save kit"}</button>;
}

/** Kits list with a pop-up editor (items and time, picked like on an estimate). */
export function KitsClient({ kits, priceList, suppliers, pricing, rates, archive }: {
  kits: Kit[]; priceList: PriceItem[]; suppliers: string[]; pricing: Pricing; rates: Rate[]; archive: (fd: FormData) => Promise<void>;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Kit | "new" | null>(null);
  const [state, action] = useActionState<SaveKitResult, FormData>(saveKitSafe, null);
  useEffect(() => { if (state?.ok) { setEditing(null); router.refresh(); } }, [state, router]);
  const k = editing === "new" ? null : editing;

  return (
    <>
      <div className="space-y-2">
        {kits.map((kit) => (
          <div key={kit.id} className="card flex flex-wrap items-start justify-between gap-2 text-sm">
            <button type="button" className="text-left" onClick={() => setEditing(kit)}>
              <div className="font-semibold hover:underline">{kit.name} <span className="font-normal text-brand-mute">· £{gbp(kit.total)}</span></div>
              <div className="text-xs text-brand-mute">{kit.lines.map((l) => `${l.quantity} × ${l.description.split("\n")[0]}`).join(" · ")}</div>
            </button>
            <form action={archive} onSubmit={(e) => { if (!confirm("Remove this kit?")) e.preventDefault(); }}>
              <input type="hidden" name="id" value={kit.id} /><button className="text-xs text-red-700 underline">Remove</button>
            </form>
          </div>
        ))}
        {!kits.length && <p className="text-sm text-brand-mute">No kits yet.</p>}
      </div>
      <button type="button" className="btn-outline mt-3" onClick={() => setEditing("new")}>+ New kit</button>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={k ? "Edit kit" : "New kit"}>
        <form key={k?.id ?? "new"} action={action} className="space-y-3 p-5">
          {k && <input type="hidden" name="id" value={k.id} />}
          {state && !state.ok && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{state.error}</div>}
          <div><label className="label">Kit name</label><input className="input" name="name" required defaultValue={k?.name ?? ""} placeholder="e.g. Single door access control kit" /></div>
          <div><label className="label">Description (used when added as one line)</label>
            <textarea className="input min-h-16" name="description" defaultValue={k?.description ?? ""} /></div>
          <InvoiceLines forKit priceList={priceList} suppliers={suppliers} pricing={pricing} rates={rates}
            initial={(k?.lines ?? []).map((l) => ({ kind: "item", description: l.description, quantity: String(l.quantity), unit_price: String(l.unit_price), labour_rate_id: l.labour_rate_id }))} />
          <div className="flex gap-2"><Save /><button type="button" className="btn-outline" onClick={() => setEditing(null)}>Cancel</button></div>
        </form>
      </Modal>
    </>
  );
}
