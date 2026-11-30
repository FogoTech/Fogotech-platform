"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { Modal } from "@/components/Modal";
import { quickAddItem, type QuickItemResult } from "@/app/actions/customers";

export type Line = { kind: "item" | "heading" | "text"; description: string; quantity: string; unit_price: string };
export type PriceItem = { d: string; p: number };

const gbp = (n: number) => n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Description box with type-ahead search of the price list, plus a ▾ button to browse it all. */
function ItemPicker({ value, onChange, onPick, priceList, onNewItem }: {
  value: string; onChange: (v: string) => void; onPick: (item: PriceItem) => void; priceList: PriceItem[]; onNewItem: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [browse, setBrowse] = useState(false);
  const [hi, setHi] = useState(0);
  const q = value.trim().toLowerCase();
  const matches = useMemo(() => {
    if (browse && !q) return priceList.slice(0, 300);
    if (!q) return [];
    const words = q.split(/\s+/);
    return priceList
      .filter((x) => { const d = x.d.toLowerCase(); return words.every((w) => d.includes(w)); })
      .sort((a, b) => Number(!a.d.toLowerCase().startsWith(q)) - Number(!b.d.toLowerCase().startsWith(q)) || a.d.localeCompare(b.d))
      .slice(0, 50);
  }, [q, browse, priceList]);
  const exact = !!q && priceList.some((x) => x.d.trim().toLowerCase() === q);
  const show = open && (matches.length > 0 || (!!q && !exact));
  const pick = (x: PriceItem) => { onPick(x); setOpen(false); setBrowse(false); };

  return (
    <div className="relative col-span-12 md:col-span-6">
      <div className="flex gap-1">
        <textarea className="input min-h-11 flex-1" rows={Math.min(4, Math.max(1, value.split("\n").length))}
          value={value} placeholder="Start typing to search items, or type your own"
          onChange={(e) => { onChange(e.target.value); setOpen(true); setBrowse(false); setHi(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => { setOpen(false); setBrowse(false); }, 150)}
          onKeyDown={(e) => {
            if (!show) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, matches.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); pick(matches[hi]); }
            else if (e.key === "Escape") setOpen(false);
          }} />
        <button type="button" className="btn-outline px-3" aria-label="Show all items"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { setBrowse((b) => !b || !open); setOpen(true); setHi(0); }}>▾</button>
      </div>
      {show && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-brand-line bg-white shadow-lg">
          {q && !exact && (
            <li>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onNewItem(value.trim()); }}
                className="w-full border-b border-brand-line px-3 py-2 text-left text-sm font-semibold text-brand-green hover:bg-brand-bg">
                + Save &ldquo;{value.trim().split("\n")[0].slice(0, 60)}&rdquo; as a new item
              </button>
            </li>
          )}
          {matches.map((x, i) => (
            <li key={i}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(x)}
                className={`flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-sm ${i === hi ? "bg-brand-bg" : "hover:bg-brand-bg"}`}>
                <span>{x.d}</span><span className="shrink-0 font-semibold">£{gbp(x.p)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Editable invoice/estimate lines. Saves as JSON in a hidden field called lines_json. */
export function InvoiceLines({ initial, priceList, amountPaid = 0, sectionsHint = false }: {
  initial: Line[]; priceList: PriceItem[]; amountPaid?: number; sectionsHint?: boolean;
}) {
  const [lines, setLines] = useState<Line[]>(initial.length ? initial : [{ kind: "item", description: "", quantity: "1", unit_price: "" }]);
  const [items, setItems] = useState<PriceItem[]>(priceList);
  const [newItem, setNewItem] = useState<{ line: number | null; text: string } | null>(null);
  const [itemState, itemAction] = useActionState<QuickItemResult, FormData>(quickAddItem, null);
  useEffect(() => {
    if (!itemState?.ok) return;
    const it = { d: itemState.d, p: itemState.p };
    setItems((l) => [it, ...l]);
    setNewItem((n) => {
      if (n?.line != null) setLines((ls) => ls.map((l, j) => (j === n.line ? { ...l, description: it.d, unit_price: String(it.p) } : l)));
      else setLines((ls) => [...ls, { kind: "item", description: it.d, quantity: "1", unit_price: String(it.p) }]);
      return null;
    });
  }, [itemState]);

  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const move = (i: number, by: number) => setLines((ls) => {
    const j = i + by; if (j < 0 || j >= ls.length) return ls;
    const copy = [...ls]; [copy[i], copy[j]] = [copy[j], copy[i]]; return copy;
  });
  const amount = (l: Line) => (l.kind === "item" ? Math.round((Number(l.quantity) || 0) * (Number(l.unit_price) || 0) * 100) / 100 : 0);
  const subtotal = lines.reduce((a, l) => a + amount(l), 0);
  // Subtotal of the section each line belongs to, shown after the last line of a section
  const sectionEnds = new Map<number, number>();
  {
    let run = 0, started = false, last = -1;
    lines.forEach((l, i) => {
      if (l.kind === "heading") { if (started && last >= 0) sectionEnds.set(last, run); run = 0; started = true; }
      run += amount(l); last = i;
    });
    if (started && last >= 0) sectionEnds.set(last, run);
  }

  return (
    <div>
      <input type="hidden" name="lines_json" value={JSON.stringify(lines)} />

      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i} className={`rounded-lg border p-2 ${l.kind === "heading" ? "mt-4 border-brand-gold bg-brand-gold-light/40" : l.kind === "text" ? "border-dashed border-brand-line bg-brand-bg" : "border-brand-line bg-white"}`}>
            {l.kind === "heading" ? (
              <input className="input font-semibold" value={l.description} placeholder="Section heading, e.g. First fix, CCTV or ADDITIONALS"
                onChange={(e) => set(i, { description: e.target.value })} />
            ) : l.kind === "text" ? (
              <textarea className="input min-h-11" rows={Math.min(4, Math.max(1, l.description.split("\n").length))} value={l.description}
                placeholder="Note line (no price), e.g. Move kiosks to marquee pole" onChange={(e) => set(i, { description: e.target.value })} />
            ) : (
              <div className="grid grid-cols-12 gap-2">
                <ItemPicker value={l.description} priceList={items} onNewItem={(text) => setNewItem({ line: i, text })}
                  onChange={(v) => set(i, { description: v })}
                  onPick={(x) => set(i, { description: x.d, unit_price: String(x.p) })} />
                <input className="input col-span-3 md:col-span-1" inputMode="decimal" value={l.quantity} aria-label="Quantity"
                  onChange={(e) => set(i, { quantity: e.target.value })} />
                <input className="input col-span-4 md:col-span-2" inputMode="decimal" value={l.unit_price} placeholder="Unit £" aria-label="Unit price"
                  onChange={(e) => set(i, { unit_price: e.target.value })} />
                <div className="col-span-5 self-center text-right text-sm font-semibold md:col-span-3">£{gbp(amount(l))}</div>
              </div>
            )}
            <div className="mt-1 flex items-center justify-end gap-3 text-xs">
              {sectionEnds.has(i) && <span className="mr-auto font-semibold">Section subtotal £{gbp(sectionEnds.get(i)!)}</span>}
              <button type="button" className="text-brand-mute hover:text-brand-green" onClick={() => move(i, -1)}>↑ Up</button>
              <button type="button" className="text-brand-mute hover:text-brand-green" onClick={() => move(i, 1)}>↓ Down</button>
              <button type="button" className="text-red-700" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>Remove</button>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-outline" onClick={() => setLines((ls) => [...ls, { kind: "item", description: "", quantity: "1", unit_price: "" }])}>+ Add line</button>
        <button type="button" className="btn-outline" onClick={() => setLines((ls) => [...ls, { kind: "heading", description: "", quantity: "", unit_price: "" }])}>+ Add {sectionsHint ? "section" : "heading"}</button>
        <button type="button" className="btn-outline" onClick={() => setLines((ls) => [...ls, { kind: "text", description: "", quantity: "", unit_price: "" }])}>+ Add note line</button>
        <button type="button" className="btn-outline" onClick={() => setNewItem({ line: null, text: "" })}>+ New item</button>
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

      <Modal open={!!newItem} onClose={() => setNewItem(null)} title="New item for the price list">
        <form action={itemAction} className="grid gap-3 p-5 sm:grid-cols-2">
          {itemState && !itemState.ok && <div className="rounded bg-red-50 p-2 text-sm text-red-700 sm:col-span-2">{itemState.error}</div>}
          <div className="sm:col-span-2"><label className="label">Description (as it shows on estimates and invoices)</label>
            <textarea className="input min-h-20" name="description" defaultValue={newItem?.text ?? ""} required autoFocus
              placeholder={"e.g. Single Network point\n- Inc. Cable & connectors"} /></div>
          <div><label className="label">Sell price £</label><input className="input" name="unit_price" inputMode="decimal" required /></div>
          <div><label className="label">Cost price £ (optional)</label><input className="input" name="cost_price" inputMode="decimal" /></div>
          <div className="sm:col-span-2"><label className="label">Item code (optional)</label><input className="input" name="code" /></div>
          <div className="flex gap-2 sm:col-span-2"><SaveItem /><button type="button" className="btn-outline" onClick={() => setNewItem(null)}>Cancel</button></div>
          <p className="text-xs text-brand-mute sm:col-span-2">Saved to your price list for next time, and added to this line.</p>
        </form>
      </Modal>
    </div>
  );
}

function SaveItem() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save item"}</button>;
}
