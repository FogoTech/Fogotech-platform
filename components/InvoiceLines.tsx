"use client";

import { useMemo, useState } from "react";

export type Line = { kind: "item" | "heading"; description: string; quantity: string; unit_price: string };
export type PriceItem = { d: string; p: number };

const gbp = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Editable invoice lines. Saves as JSON in a hidden field called lines_json. */
export function InvoiceLines({ initial, priceList, amountPaid = 0 }: { initial: Line[]; priceList: PriceItem[]; amountPaid?: number }) {
  const [lines, setLines] = useState<Line[]>(initial.length ? initial : [{ kind: "item", description: "", quantity: "1", unit_price: "" }]);
  const prices = useMemo(() => new Map(priceList.map((x) => [x.d.toLowerCase(), x.p])), [priceList]);

  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const move = (i: number, by: number) => setLines((ls) => {
    const j = i + by; if (j < 0 || j >= ls.length) return ls;
    const copy = [...ls]; [copy[i], copy[j]] = [copy[j], copy[i]]; return copy;
  });
  const amount = (l: Line) => (l.kind === "item" ? Math.round((Number(l.quantity) || 0) * (Number(l.unit_price) || 0) * 100) / 100 : 0);
  const subtotal = lines.reduce((a, l) => a + amount(l), 0);

  return (
    <div>
      <input type="hidden" name="lines_json" value={JSON.stringify(lines)} />
      <datalist id="price-list">{priceList.map((x, i) => <option key={i} value={x.d}>£{gbp(x.p)}</option>)}</datalist>

      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i} className={`rounded-lg border p-2 ${l.kind === "heading" ? "border-brand-gold bg-brand-gold-light/40" : "border-brand-line bg-white"}`}>
            {l.kind === "heading" ? (
              <input className="input font-semibold" value={l.description} placeholder="Section heading, e.g. ADDITIONALS or Second fix"
                onChange={(e) => set(i, { description: e.target.value })} />
            ) : (
              <div className="grid grid-cols-12 gap-2">
                <textarea className="input col-span-12 min-h-11 md:col-span-6" rows={Math.min(4, Math.max(1, l.description.split("\n").length))}
                  value={l.description} placeholder="Description (a new line shows as a second line on the invoice)"
                  onChange={(e) => set(i, { description: e.target.value })} />
                <input className="input col-span-3 md:col-span-1" inputMode="decimal" value={l.quantity} aria-label="Quantity"
                  onChange={(e) => set(i, { quantity: e.target.value })} />
                <input className="input col-span-4 md:col-span-2" inputMode="decimal" value={l.unit_price} placeholder="Unit £" aria-label="Unit price"
                  onChange={(e) => set(i, { unit_price: e.target.value })} />
                <div className="col-span-5 self-center text-right text-sm font-semibold md:col-span-3">£{gbp(amount(l))}</div>
              </div>
            )}
            {l.kind === "item" && (
              <input className="input mt-2 text-sm" list="price-list" placeholder="🔎 Pick from the price list (fills description and price)"
                onChange={(e) => {
                  const p = prices.get(e.target.value.trim().toLowerCase());
                  if (p !== undefined) { set(i, { description: e.target.value, unit_price: String(p) }); e.target.value = ""; }
                }} />
            )}
            <div className="mt-1 flex justify-end gap-3 text-xs">
              <button type="button" className="text-brand-mute hover:text-brand-green" onClick={() => move(i, -1)}>↑ Up</button>
              <button type="button" className="text-brand-mute hover:text-brand-green" onClick={() => move(i, 1)}>↓ Down</button>
              <button type="button" className="text-red-700" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>Remove</button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-outline" onClick={() => setLines((ls) => [...ls, { kind: "item", description: "", quantity: "1", unit_price: "" }])}>+ Add line</button>
        <button type="button" className="btn-outline" onClick={() => setLines((ls) => [...ls, { kind: "heading", description: "", quantity: "", unit_price: "" }])}>+ Add heading</button>
      </div>

      <div className="mt-4 ml-auto max-w-xs space-y-1 text-sm">
        <div className="flex justify-between"><span>Subtotal</span><span>£{gbp(subtotal)}</span></div>
        <div className="flex justify-between font-semibold"><span>Total</span><span>£{gbp(subtotal)}</span></div>
        {amountPaid > 0 && (
          <>
            <div className="flex justify-between text-brand-mute"><span>Less amount paid</span><span>£{gbp(amountPaid)}</span></div>
            <div className="flex justify-between rounded bg-brand-green px-2 py-1 font-bold text-white"><span>Amount due</span><span>£{gbp(subtotal - amountPaid)}</span></div>
          </>
        )}
        <p className="text-xs text-brand-mute">Not VAT registered – no VAT added.</p>
      </div>
    </div>
  );
}
