"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { saveItem, type SaveItemResult, type SavedItem } from "@/app/actions/items";
import { createClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/image";
import { safeAction } from "@/lib/safe-action";

const saveItemSafe = safeAction(saveItem);

export type Pricing = { markupStandard: number; markupLevel2: number; level2Name: string };
export type ItemRow = {
  id: string; code: string | null; description: string | null; supplier: string | null; buy_price: number | null; buy_includes_vat: boolean;
  pricing_method: string; markup_pct: number | null; level2_markup_pct: number | null; unit_price: number; level2_price: number | null;
  image_path?: string | null; image_url?: string | null;
};

const two = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : "0.00");

function Save() {
  const { pending } = useFormStatus();
  return <button type="submit" className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save item"}</button>;
}
/* eslint-disable @next/next/no-img-element */

/** Price list item form, like Tradify's: optional supplier, buy price and markup with calculated sell prices. */
export function ItemForm({ item, initialText = "", suppliers, pricing, onSaved, onCancel }: {
  item?: ItemRow | null; initialText?: string; suppliers: string[]; pricing: Pricing;
  onSaved: (item: SavedItem) => void; onCancel: () => void;
}) {
  const [state, action] = useActionState<SaveItemResult, FormData>(saveItemSafe, null);
  const [fromSupplier, setFromSupplier] = useState(!!item?.supplier);
  const [method, setMethod] = useState(item?.pricing_method ?? (item ? "manual" : "markup"));
  const [buy, setBuy] = useState(item?.buy_price != null ? String(Number(item.buy_price)) : "");
  const [m1, setM1] = useState(String(item?.markup_pct ?? pricing.markupStandard));
  const [m2, setM2] = useState(String(item?.level2_markup_pct ?? pricing.markupLevel2));
  const [sell, setSell] = useState(item ? String(Number(item.unit_price)) : "");
  const [sell2, setSell2] = useState(item?.level2_price != null ? String(Number(item.level2_price)) : "");

  const [img, setImg] = useState<string | null>(item?.image_path ?? null);
  const [preview, setPreview] = useState<string | null>(item?.image_url ?? null);
  const [uploading, setUploading] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);

  useEffect(() => { if (state?.ok) onSaved(state.item); }, [state, onSaved]);

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setUploading(true); setImgError(null);
    try {
      const blob = await shrinkImage(file, 1000);
      const path = `${crypto.randomUUID()}.jpg`;
      const { error } = await createClient().storage.from("item-images").upload(path, blob, { contentType: "image/jpeg" });
      if (error) throw error;
      setImg(path); setPreview(URL.createObjectURL(blob));
    } catch (e) {
      setImgError(e instanceof Error ? e.message : "Upload failed");
    } finally { setUploading(false); }
  }

  const b = Number(buy) || 0;
  const calc1 = b * (1 + (Number(m1) || 0) / 100), calc2 = b * (1 + (Number(m2) || 0) / 100);

  return (
    <form action={action} className="grid gap-3 p-5">
      {item && <input type="hidden" name="id" value={item.id} />}
      {state && !state.ok && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{state.error}</div>}

      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" name="from_supplier" checked={fromSupplier} onChange={(e) => setFromSupplier(e.target.checked)} className="peer sr-only" />
        <span className="relative inline-block h-6 w-11 rounded-full bg-stone-300 transition peer-checked:bg-brand-green after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" />
        Item is purchased from a supplier
      </label>

      <div><label className="label">Description (as it shows on estimates and invoices) *</label>
        <textarea className="input min-h-20" name="description" required defaultValue={item?.description ?? initialText} maxLength={1000}
          placeholder={"e.g. Single Network point\n- Inc. Cable & connectors"} /></div>

      <div>
        <label className="label">Picture (optional)</label>
        <input type="hidden" name="image_path" value={img ?? ""} />
        <div className="flex items-center gap-3">
          {preview && <img src={preview} alt="" className="h-16 w-16 rounded border border-brand-line object-contain" />}
          <label className="btn-outline cursor-pointer text-sm">
            {uploading ? "Uploading…" : preview ? "Change picture" : "Add picture"}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => pickImage(e.target.files?.[0])} disabled={uploading} />
          </label>
          {preview && <button type="button" className="text-xs text-red-700 underline" onClick={() => { setImg(null); setPreview(null); }}>Remove</button>}
        </div>
        {imgError && <p className="mt-1 text-xs text-red-700">{imgError}</p>}
      </div>

      {fromSupplier && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Supplier *</label>
            <input className="input" name="supplier" list="supplier-list" defaultValue={item?.supplier ?? ""} placeholder="Search or type a new supplier" required />
            <datalist id="supplier-list">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
          <div><label className="label">Item / supplier code</label><input className="input" name="code" defaultValue={item?.code ?? ""} /></div>
        </div>
      )}
      {!fromSupplier && <input type="hidden" name="code" value={item?.code ?? ""} />}

      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">{fromSupplier ? "Buy price £ *" : "Cost £"}</label>
          <input className="input" name="buy_price" inputMode="decimal" value={buy} onChange={(e) => setBuy(e.target.value)} placeholder="0.00" /></div>
        <div>
          <label className="label">Pricing method</label>
          <select className="input" name="pricing_method" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="markup">Calculate the price using buy price + markup</option>
            <option value="manual">I want to enter the price</option>
            <option value="later">Let me enter the price later</option>
          </select>
        </div>
      </div>

      {method !== "later" && (
        <div className="overflow-hidden rounded-lg border border-brand-line">
          <div className="grid grid-cols-3 gap-2 bg-brand-bg px-3 py-2 text-xs font-semibold text-brand-mute">
            <span>Pricing level</span><span className="text-right">{method === "markup" ? "Markup %" : ""}</span><span className="text-right">Sell price £</span>
          </div>
          {[
            { label: "Standard markup", m: m1, setM: setM1, mName: "markup_pct", calc: calc1, s: sell, setS: setSell, sName: "unit_price" },
            { label: pricing.level2Name, m: m2, setM: setM2, mName: "level2_markup_pct", calc: calc2, s: sell2, setS: setSell2, sName: "level2_price" },
          ].map((r) => (
            <div key={r.sName} className="grid grid-cols-3 items-center gap-2 border-t border-brand-line px-3 py-2 text-sm">
              <span>{r.label}</span>
              {method === "markup" ? (
                <input className="input text-right" name={r.mName} inputMode="decimal" value={r.m} onChange={(e) => r.setM(e.target.value)} />
              ) : <span />}
              {method === "markup" ? (
                <span className="text-right font-semibold">{two(r.calc)}<input type="hidden" name={r.sName} value={two(r.calc)} /></span>
              ) : (
                <input className="input text-right" name={r.sName} inputMode="decimal" value={r.s} onChange={(e) => r.setS(e.target.value)}
                  placeholder={r.sName === "unit_price" ? "0.00" : "optional"} required={r.sName === "unit_price"} />
              )}
            </div>
          ))}
        </div>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="buy_includes_vat" defaultChecked={item?.buy_includes_vat ?? false} className="h-5 w-5 accent-brand-green" /> Buy price includes VAT
      </label>
      <p className="text-xs text-brand-mute">The standard price is used on estimates and invoices.</p>
      <div className="flex gap-2"><Save /><button type="button" className="btn-outline" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
