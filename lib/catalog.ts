import type { SupabaseClient } from "@supabase/supabase-js";

export type Rate = { id: string; name: string; rate: number; unit: string };
export type KitLine = { line_type: string; description: string; quantity: number; unit_price: number; labour_rate_id: string | null; item_id: string | null };
export type Kit = { id: string; name: string; description: string | null; lines: KitLine[]; total: number };

/** Everything the line editor needs: price list (own items first), suppliers, markups, labour rates and kits. */
export async function loadCatalog(supabase: SupabaseClient, extraPicPaths: (string | null)[] = []) {
  const [{ data: own }, { data: old }, { data: sup }, { data: s }, { data: rates }, { data: kits }] = await Promise.all([
    supabase.from("items").select("name, description, unit_price, image_path").eq("active", true).order("name"),
    supabase.from("tradify_price_list").select("description, sell_price_standard").order("description"),
    supabase.from("suppliers").select("name").eq("active", true).order("name"),
    supabase.from("company_settings").select("markup_standard, markup_level2, level2_name").maybeSingle(),
    supabase.from("labour_rates").select("id, name, rate, unit").eq("active", true).order("sort_order").order("name"),
    supabase.from("kits").select("id, name, description, kit_lines(line_type, description, quantity, unit_price, labour_rate_id, item_id, sort_order)").eq("active", true).order("name"),
  ]);
  const paths = [...new Set([...(own ?? []).map((i) => i.image_path), ...extraPicPaths].filter(Boolean) as string[])];
  const { data: links } = paths.length ? await supabase.storage.from("item-images").createSignedUrls(paths, 3600) : { data: [] };
  const picUrl = (p: string | null | undefined) => (p ? links?.find((x) => x.path === p)?.signedUrl ?? null : null);

  return {
    picUrl,
    priceList: [
      ...(own ?? []).map((i) => ({ d: (i.description || i.name) as string, p: Number(i.unit_price) || 0, img: i.image_path, url: picUrl(i.image_path) })),
      ...(old ?? []).filter((p) => p.description).map((p) => ({ d: p.description as string, p: Number(p.sell_price_standard) || 0 })),
    ],
    suppliers: (sup ?? []).map((x) => x.name as string),
    pricing: { markupStandard: Number(s?.markup_standard ?? 30), markupLevel2: Number(s?.markup_level2 ?? 50), level2Name: s?.level2_name ?? "50%" },
    rates: (rates ?? []).map((r) => ({ id: r.id, name: r.name, rate: Number(r.rate), unit: r.unit })) as Rate[],
    kits: (kits ?? []).map((k) => {
      const lines = ((k.kit_lines ?? []) as (KitLine & { sort_order: number })[]).sort((a, b) => a.sort_order - b.sort_order)
        .map((l) => ({ ...l, quantity: Number(l.quantity), unit_price: Number(l.unit_price) }));
      return { id: k.id, name: k.name, description: k.description, lines, total: lines.reduce((a, l) => a + Math.round(l.quantity * l.unit_price * 100) / 100, 0) };
    }) as Kit[],
  };
}
