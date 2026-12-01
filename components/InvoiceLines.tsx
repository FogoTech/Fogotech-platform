"use client";
/* eslint-disable @next/next/no-img-element */

import { useCallback, useMemo, useState } from "react";
import { Modal } from "@/components/Modal";
import { ItemForm, type Pricing } from "@/components/ItemForm";
import type { SavedItem } from "@/app/actions/items";
import type { Kit, Rate } from "@/lib/catalog";

export type Line = { kind: "item" | "heading" | "text"; description: string; quantity: string; unit_price: string; image_path?: string | null; image_url?: string | null; show_image?: boolean; labour_rate_id?: string | null; optional?: boolean; optional_label?: string | null };
export type PriceItem = { d: string; p: number; img?: string | null; url?: string | null };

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
export function InvoiceLines({ initial, priceList, amountPaid = 0, sectionsHint = false, suppliers = [], pricing, allowImages = false, allowOptional = false, rates = [], kits = [], forKit = false }: {
  initial: Line[]; priceList: PriceItem[]; amountPaid?: number; sectionsHint?: boolean; suppliers?: string[]; pricing: Pricing; allowImages?: boolean;
  rates?: Rate[]; kits?: Kit[]; forKit?: boolean; allowOptional?: boolean;
}) {
  const [kitOpen, setKitOpen] = useState(false);
  const [kitQ, setKitQ] = useState("");
  const unitWord = (u: string | undefined) => (u === "day" ? "days" : u === "visit" ? "visits" : "hours");
  const rateOf = (id?: string | null) => rates.find((r) => r.id === id);
  const addKit = (k: Kit, asOne: boolean) => {
    setLines((ls) => asOne
      ? [...ls, { kind: "item", description: [k.name, k.description].filter(Boolean).join("\n"), quantity: "1", unit_price: k.total.toFixed(2) }]
      : [...ls, ...k.lines.map((l) => ({ kind: "item" as const, description: l.description, quantity: String(l.quantity), unit_price: String(l.unit_price), labour_rate_id: l.labour_rate_id }))]);
    setKitOpen(false);
  };
  const [lines, setLines] = useState<Line[]>(initial.length ? initial : [{ kind: "item", description: "", quantity: "1", unit_price: "" }]);
  const [items, setItems] = useState<PriceItem[]>(priceList);
  const [newItem, setNewItem] = useState<{ line: number | null; text: string } | null>(null);
  const onItemSaved = useCallback((it: SavedItem) => {
    setItems((l) => [{ d: it.d, p: it.p, img: it.img, url: it.url }, ...l]);
    const pic = { image_path: it.img, image_url: it.url, show_image: !!it.img };
    setNewItem((n) => {
      if (n?.line != null) setLines((ls) => ls.map((l, j) => (j === n.line ? { ...l, description: it.d, unit_price: String(it.p), ...pic } : l)));
      else setLines((ls) => [...ls, { kind: "item", description: it.d, quantity: "1", unit_price: String(it.p), ...pic }]);
      return null;
    });
  }, []);

  const set = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const move = (i: number, by: number) => setLines((ls) => {
    const j = i + by; if (j < 0 || j >= ls.length) return ls;
    const copy = [...ls]; [copy[i], copy[j]] = [copy[j], copy[i]]; return copy;
  });
  const amount = (l: Line) => (l.kind === "item" ? Math.round((Number(l.quantity) || 0) * (Number(l.unit_price) || 0) * 100) / 100 : 0);
  // Optional lines show their price but stay out of subtotals and the total
  const counted = (l: Line) => (l.optional ? 0 : amount(l));
  const subtotal = lines.reduce((a, l) => a + counted(l), 0);
  const optionalTotal = lines.reduce((a, l) => a + (l.optional ? amount(l) : 0), 0);
  // Subtotal of the section each line belongs to, shown after the last line of a section
  const sectionEnds = new Map<number, number>();
  {
    // Once there's any section heading, lines above the first heading count as a section too
    let run = 0, started = lines.some((l) => l.kind === "heading"), last = -1;
    lines.forEach((l, i) => {
      if (l.kind === "heading") { if (started && last >= 0 && lines[last].kind !== "heading") sectionEnds.set(last, run); run = 0; started = true; }
      run += counted(l); last = i;
    });
    if (started && last >= 0) sectionEnds.set(last, run);
  }

  return (
    <div>
      <datalist id="optional-labels"><option value="Optional upgrade" /><option value="Optional additional" /><option value="Recommended" /></datalist>
      <input type="hidden" name="lines_json" value={JSON.stringify(lines.map(({ image_url: _u, ...l }) => l))} />

      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i} className={`rounded-lg border p-2 ${l.kind === "heading" ? "mt-4 border-brand-gold bg-brand-gold-light/40" : l.kind === "text" ? "border-dashed border-brand-line bg-brand-bg" : l.optional ? "border-amber-400 bg-amber-50" : "border-brand-line bg-white"}`}>
            {l.kind === "heading" ? (
              <input className="input font-semibold" value={l.description} placeholder="Section heading, e.g. First fix, CCTV or ADDITIONALS"
                onChange={(e) => set(i, { description: e.target.value })} />
            ) : l.kind === "text" ? (
              <textarea className="input min-h-11" rows={Math.min(4, Math.max(1, l.description.split("\n").length))} value={l.description}
                placeholder="Note line (no price), e.g. Move kiosks to marquee pole" onChange={(e) => set(i, { description: e.target.value })} />
            ) : (
              <div className="grid grid-cols-12 gap-2">
                {l.labour_rate_id !== undefined && l.labour_rate_id !== null ? (
                  <div className="col-span-12 space-y-2 md:col-span-6">
                    <select className="input font-semibold" value={l.labour_rate_id} aria-label="Time rate"
                      onChange={(e) => { const r = rateOf(e.target.value); if (r) set(i, { labour_rate_id: r.id, description: r.name, unit_price: String(r.rate) }); }}>
                      {rates.map((r) => <option key={r.id} value={r.id}>{r.name} – £{gbp(r.rate)}/{r.unit}</option>)}
                    </select>
                    <textarea className="input min-h-11 text-sm" rows={Math.min(4, Math.max(1, l.description.split("\n").length))} value={l.description}
                      onChange={(e) => set(i, { description: e.target.value })} aria-label="Description on the PDF" />
                  </div>
                ) : (
                <ItemPicker value={l.description} priceList={items} onNewItem={(text) => setNewItem({ line: i, text })}
                  onChange={(v) => set(i, { description: v })}
                  onPick={(x) => set(i, { description: x.d, unit_price: String(x.p), image_path: x.img ?? null, image_url: x.url ?? null, show_image: false })} />
                )}
                <input className="input col-span-3 self-start md:col-span-1" inputMode="decimal" value={l.quantity} aria-label="Quantity" title={l.labour_rate_id ? unitWord(rateOf(l.labour_rate_id)?.unit) : "Quantity"}
                  onChange={(e) => set(i, { quantity: e.target.value })} />
                <input className="input col-span-4 self-start md:col-span-2" inputMode="decimal" value={l.unit_price} placeholder="Unit £" aria-label="Unit price"
                  onChange={(e) => set(i, { unit_price: e.target.value })} />
                <div className="col-span-5 self-center text-right text-sm font-semibold md:col-span-3">£{gbp(amount(l))}</div>
              </div>
            )}
            {allowOptional && l.kind === "item" && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={!!l.optional} className="h-5 w-5 accent-amber-600"
                    onChange={(e) => set(i, { optional: e.target.checked, optional_label: e.target.checked ? l.optional_label || "Optional upgrade" : l.optional_label })} />
                  Optional – not in the total
                </label>
                {l.optional && (
                  <>
                    <input className="input h-9 max-w-64 py-1 text-sm" list="optional-labels" value={l.optional_label ?? ""} aria-label="Optional label"
                      placeholder="Optional upgrade" onChange={(e) => set(i, { optional_label: e.target.value })} />
                  </>
                )}
              </div>
            )}
            {allowImages && l.kind === "item" && l.image_path && (
              <label className="mt-2 flex items-center gap-3 text-sm">
                {l.image_url && <img src={l.image_url} alt="" className="h-12 w-12 rounded border border-brand-line object-contain" />}
                <input type="checkbox" checked={!!l.show_image} onChange={(e) => set(i, { show_image: e.target.checked })} className="h-5 w-5 accent-brand-green" />
                Show picture on the estimate
              </label>
            )}
            <div className="mt-1 flex items-center justify-end gap-3 text-xs">
              {l.labour_rate_id && <span className="mr-auto rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-800">Time · {unitWord(rateOf(l.labour_rate_id)?.unit)}</span>}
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
        {!forKit && <button type="button" className="btn-outline" onClick={() => setLines((ls) => [...ls, { kind: "heading", description: "", quantity: "", unit_price: "" }])}>+ Add {sectionsHint ? "section" : "heading"}</button>}
        {!forKit && <button type="button" className="btn-outline" onClick={() => setLines((ls) => [...ls, { kind: "text", description: "", quantity: "", unit_price: "" }])}>+ Add note line</button>}
        <button type="button" className="btn-outline" disabled={!rates.length} onClick={() => {
          const r = rates[0];
          if (r) setLines((ls) => [...ls, { kind: "item", description: r.name, quantity: "1", unit_price: String(r.rate), labour_rate_id: r.id }]);
        }}>+ Add time</button>
        {!forKit && <button type="button" className="btn-outline" onClick={() => { setKitQ(""); setKitOpen(true); }}>+ Add kit</button>}
        <button type="button" className="btn-outline" onClick={() => setNewItem({ line: null, text: "" })}>+ New item</button>
      </div>

      <div className="mt-4 ml-auto max-w-xs space-y-1 text-sm">
        <div className="flex justify-between"><span>Subtotal</span><span>£{gbp(subtotal)}</span></div>
        <div className="flex justify-between font-semibold"><span>Total</span><span>£{gbp(subtotal)}</span></div>
        {optionalTotal > 0 && <div className="flex justify-between text-amber-800"><span>Optional items (not in total)</span><span>£{gbp(optionalTotal)}</span></div>}
        {amountPaid > 0 && (
          <>
            <div className="flex justify-between text-brand-mute"><span>Less amount paid</span><span>£{gbp(amountPaid)}</span></div>
            <div className="flex justify-between rounded bg-brand-green px-2 py-1 font-bold text-white"><span>Amount due</span><span>£{gbp(subtotal - amountPaid)}</span></div>
          </>
        )}
        {!forKit && <p className="text-xs text-brand-mute">Not VAT registered – no VAT added.</p>}
      </div>

      <Modal open={kitOpen} onClose={() => setKitOpen(false)} title="Add a kit">
        <div className="space-y-3 p-5">
          {kits.length ? (
            <>
              <input className="input" placeholder="Search kits" value={kitQ} onChange={(e) => setKitQ(e.target.value)} />
              <div className="max-h-[60vh] space-y-2 overflow-auto">
                {kits.filter((k) => !kitQ || `${k.name} ${k.description ?? ""}`.toLowerCase().includes(kitQ.toLowerCase())).map((k) => (
                  <div key={k.id} className="rounded-lg border border-brand-line p-3 text-sm">
                    <div className="flex justify-between gap-2 font-semibold"><span>{k.name}</span><span>£{gbp(k.total)}</span></div>
                    <ul className="mt-1 text-xs text-brand-mute">
                      {k.lines.map((l, j) => <li key={j}>{l.quantity} × {l.description.split("\n")[0]} – £{gbp(l.quantity * l.unit_price)}</li>)}
                    </ul>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" className="btn-primary text-sm" onClick={() => addKit(k, false)}>Add as separate lines</button>
                      <button type="button" className="btn-outline text-sm" onClick={() => addKit(k, true)}>Add as one line</button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : <p className="text-sm text-brand-mute">No kits yet. Make them on the Price list page (Kits section) – e.g. a door entry kit with the intercom, lock, cable and fitting time.</p>}
        </div>
      </Modal>

      <Modal open={!!newItem} onClose={() => setNewItem(null)} title="New item for the price list">
        <ItemForm initialText={newItem?.text ?? ""} suppliers={suppliers} pricing={pricing} onSaved={onItemSaved} onCancel={() => setNewItem(null)} />
      </Modal>
    </div>
  );
}
