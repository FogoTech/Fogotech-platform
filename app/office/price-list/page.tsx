import { requireProfile } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { PriceListClient } from "@/components/PriceListClient";
import { archiveItem, savePricingLevels, saveRate, archiveRate, archiveKit } from "@/app/actions/items";
import { KitsClient } from "@/components/KitsClient";
import { loadCatalog } from "@/lib/catalog";
import type { ItemRow } from "@/components/ItemForm";

export default async function PriceList({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const [{ data }, { data: supplierRows }, { data: s }] = await Promise.all([
    supabase.from("items").select("id, code, description, name, buy_price, buy_includes_vat, pricing_method, markup_pct, level2_markup_pct, unit_price, level2_price, image_path, suppliers(name)")
      .eq("active", true).order("name"),
    supabase.from("suppliers").select("name").eq("active", true).order("name"),
    supabase.from("company_settings").select("markup_standard, markup_level2, level2_name").maybeSingle(),
  ]);
  const paths = (data ?? []).map((i) => i.image_path).filter(Boolean) as string[];
  const { data: links } = paths.length ? await supabase.storage.from("item-images").createSignedUrls(paths, 3600) : { data: [] };
  const q = (sp.q ?? "").trim().toLowerCase();
  const items: ItemRow[] = (data ?? []).map((i) => ({
    id: i.id, code: i.code, description: i.description ?? i.name, supplier: (i.suppliers as unknown as { name: string } | null)?.name ?? null,
    buy_price: i.buy_price, buy_includes_vat: i.buy_includes_vat, pricing_method: i.pricing_method, markup_pct: i.markup_pct,
    level2_markup_pct: i.level2_markup_pct, unit_price: Number(i.unit_price), level2_price: i.level2_price,
    image_path: i.image_path, image_url: i.image_path ? links?.find((x) => x.path === i.image_path)?.signedUrl ?? null : null,
  })).filter((i) => !q || [i.description, i.code, i.supplier].filter(Boolean).join(" ").toLowerCase().includes(q));
  const cat = await loadCatalog(supabase);
  const pricing = { markupStandard: Number(s?.markup_standard ?? 30), markupLevel2: Number(s?.markup_level2 ?? 50), level2Name: s?.level2_name ?? "50%" };

  return (
    <>
      <PageHeader title="Price list" />
      <form className="mb-4"><input className="input max-w-sm" name="q" defaultValue={sp.q ?? ""} placeholder="Search items, codes or suppliers" /></form>
      <PriceListClient items={items} suppliers={(supplierRows ?? []).map((x) => x.name as string)} pricing={pricing} archive={archiveItem} />
      <p className="mt-3 text-xs text-brand-mute">Your old Tradify price list is still searchable on estimates and invoices, and under Archive (Tradify).</p>

      <h2 className="mb-1 mt-10 text-lg font-semibold">Labour rates</h2>
      <p className="mb-3 text-xs text-brand-mute">Used by &quot;+ Add time&quot; on estimates and invoices.</p>
      <div className="space-y-2">
        {cat.rates.map((r) => (
          <div key={r.id} className="card flex flex-wrap items-end gap-2 py-3">
            <form action={saveRate} className="flex flex-1 flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={r.id} />
              <div className="min-w-48 flex-1"><label className="label">Name</label><input className="input" name="name" defaultValue={r.name} /></div>
              <div className="w-28"><label className="label">Rate £</label><input className="input" name="rate" inputMode="decimal" defaultValue={r.rate.toFixed(2)} /></div>
              <div className="w-28"><label className="label">Per</label>
                <select className="input" name="unit" defaultValue={r.unit}><option value="hour">hour</option><option value="day">day</option><option value="visit">visit</option></select></div>
              <SubmitButton className="btn-outline">Save</SubmitButton>
            </form>
            <form action={archiveRate}><input type="hidden" name="id" value={r.id} /><SubmitButton className="text-xs text-red-700 underline" pendingText="…">Remove</SubmitButton></form>
          </div>
        ))}
        <form action={saveRate} className="card flex flex-wrap items-end gap-2 py-3">
          <div className="min-w-48 flex-1"><label className="label">New rate name</label><input className="input" name="name" placeholder="e.g. Weekend hourly rate" /></div>
          <div className="w-28"><label className="label">Rate £</label><input className="input" name="rate" inputMode="decimal" /></div>
          <div className="w-28"><label className="label">Per</label>
            <select className="input" name="unit" defaultValue="hour"><option value="hour">hour</option><option value="day">day</option><option value="visit">visit</option></select></div>
          <SubmitButton className="btn-gold">Add rate</SubmitButton>
        </form>
      </div>

      <h2 className="mb-1 mt-10 text-lg font-semibold">Kits</h2>
      <p className="mb-3 text-xs text-brand-mute">A kit is a bundle of items and time you add in one go with &quot;+ Add kit&quot; – as separate lines or as one line.</p>
      <KitsClient kits={cat.kits} priceList={cat.priceList} suppliers={cat.suppliers} pricing={cat.pricing} rates={cat.rates} archive={archiveKit} />

      <details className="card mt-8">
        <summary className="cursor-pointer font-semibold text-brand-green">Default markups</summary>
        <form action={savePricingLevels} className="mt-3 grid gap-3 sm:grid-cols-3">
          <div><label className="label">Standard markup %</label><input className="input" name="markup_standard" inputMode="decimal" defaultValue={pricing.markupStandard} /></div>
          <div><label className="label">Second level name</label><input className="input" name="level2_name" defaultValue={pricing.level2Name} /></div>
          <div><label className="label">Second level markup %</label><input className="input" name="markup_level2" inputMode="decimal" defaultValue={pricing.markupLevel2} /></div>
          <div className="sm:col-span-3"><SubmitButton>Save markups</SubmitButton></div>
        </form>
      </details>
    </>
  );
}
