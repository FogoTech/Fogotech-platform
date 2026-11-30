"use client";
/* eslint-disable @next/next/no-img-element */

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { ItemForm, type ItemRow, type Pricing } from "@/components/ItemForm";

const gbp = (n: number | null) => (n == null ? "–" : `£${Number(n).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

/** Price list table with add/edit pop-ups. */
export function PriceListClient({ items, suppliers, pricing, archive }: {
  items: ItemRow[]; suppliers: string[]; pricing: Pricing; archive: (fd: FormData) => Promise<void>;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<ItemRow | "new" | null>(null);
  const done = useCallback(() => { setEditing(null); router.refresh(); }, [router]);

  return (
    <>
      <button type="button" className="btn-gold mb-4" onClick={() => setEditing("new")}>+ New item</button>
      {items.length ? (
        <div className="overflow-x-auto rounded-xl border border-brand-line bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-brand-bg text-left text-xs text-brand-mute">
              <tr><th className="px-3 py-2">Item</th><th className="px-3 py-2">Supplier</th><th className="px-3 py-2 text-right">Buy</th>
                <th className="px-3 py-2 text-right">Markup</th><th className="px-3 py-2 text-right">Sell</th><th className="px-3 py-2 text-right">{pricing.level2Name}</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-brand-line">
              {items.map((i) => (
                <tr key={i.id} className="hover:bg-brand-bg">
                  <td className="flex items-start gap-2 px-3 py-2">
                    {i.image_url && <img src={i.image_url} alt="" className="h-10 w-10 shrink-0 rounded border border-brand-line object-contain" />}
                    <div>
                    <button type="button" className="text-left font-medium hover:underline" onClick={() => setEditing(i)}>{(i.description ?? "").split("\n")[0]}</button>
                    {i.code && <div className="text-xs text-brand-mute">{i.code}</div>}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-brand-mute">{i.supplier ?? ""}</td>
                  <td className="px-3 py-2 text-right">{gbp(i.buy_price)}</td>
                  <td className="px-3 py-2 text-right">{i.pricing_method === "markup" && i.markup_pct != null ? `${Number(i.markup_pct)}%` : ""}</td>
                  <td className="px-3 py-2 text-right font-semibold">{i.pricing_method === "later" ? "To price" : gbp(i.unit_price)}</td>
                  <td className="px-3 py-2 text-right">{gbp(i.level2_price)}</td>
                  <td className="px-3 py-2 text-right">
                    <form action={archive} onSubmit={(e) => { if (!confirm("Remove this item from the price list?")) e.preventDefault(); }}>
                      <input type="hidden" name="id" value={i.id} />
                      <button className="text-xs text-red-700 underline">Remove</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="card text-sm text-brand-mute">No items yet. Add them here, or with &quot;+ New item&quot; while writing an estimate or invoice.</div>}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? "New price list item" : "Edit price list item"}>
        <ItemForm key={editing === "new" ? "new" : editing?.id} item={editing === "new" ? null : editing} suppliers={suppliers} pricing={pricing}
          onSaved={done} onCancel={() => setEditing(null)} />
      </Modal>
    </>
  );
}
