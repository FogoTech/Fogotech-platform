"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";

export type SavedItem = { id: string; d: string; p: number; img: string | null; url: string | null };
export type SaveItemResult = { ok: true; item: SavedItem } | { ok: false; error: string } | null;

const money = (v: unknown, dp = 2) => {
  const n = Number(String(v ?? "").replace(/[£,\s]/g, ""));
  return Number.isFinite(n) && String(v ?? "").trim() !== "" ? Math.round(n * 10 ** dp) / 10 ** dp : null;
};

/** Adds or updates a price list item (with supplier, buy price and markup). */
export async function saveItem(_prev: SaveItemResult, formData: FormData): Promise<SaveItemResult> {
  const { supabase } = await requireProfile(["office"]);
  const get = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const id = get("id");
  const description = get("description");
  if (!description) return { ok: false, error: "Please enter a description." };

  const fromSupplier = formData.get("from_supplier") === "on";
  let supplierId: string | null = null;
  if (fromSupplier) {
    const name = get("supplier");
    if (!name) return { ok: false, error: "Please choose or type the supplier." };
    const { data: found } = await supabase.from("suppliers").select("id").ilike("name", name).maybeSingle();
    if (found) supplierId = found.id;
    else {
      const { data: made, error } = await supabase.from("suppliers").insert({ name }).select("id").single();
      if (error) return { ok: false, error: error.message };
      supplierId = made.id;
    }
  }

  const method = (get("pricing_method") ?? "manual") as "markup" | "manual" | "later";
  const buy = money(get("buy_price"), 4);
  const m1 = money(get("markup_pct")), m2 = money(get("level2_markup_pct"));
  let sell = money(get("unit_price")), sell2 = money(get("level2_price"));
  if (method === "markup") {
    if (buy === null) return { ok: false, error: "Enter the buy price to work out the sell price." };
    sell = Math.round(buy * (1 + (m1 ?? 0) / 100) * 100) / 100;
    sell2 = m2 === null ? null : Math.round(buy * (1 + m2 / 100) * 100) / 100;
  } else if (method === "later") {
    sell = 0; sell2 = null;
  } else if (sell === null) {
    return { ok: false, error: "Enter the sell price (or choose 'enter the price later')." };
  }

  const row = {
    code: get("code"), name: description.split("\n")[0].slice(0, 120), description,
    supplier_id: supplierId, buy_price: buy, buy_includes_vat: formData.get("buy_includes_vat") === "on",
    pricing_method: method, markup_pct: method === "markup" ? m1 : null, level2_markup_pct: method === "markup" ? m2 : null,
    unit_price: sell ?? 0, level2_price: sell2, cost_price: buy, vat_rate: 0, active: true,
    image_path: get("image_path"),
  };
  const res = id
    ? await supabase.from("items").update(row).eq("id", id).select("id, description, unit_price, image_path").single()
    : await supabase.from("items").insert(row).select("id, description, unit_price, image_path").single();
  if (res.error || !res.data) return { ok: false, error: res.error?.message ?? "Could not save the item." };
  revalidatePath("/office/price-list");
  const url = res.data.image_path
    ? (await supabase.storage.from("item-images").createSignedUrl(res.data.image_path, 3600)).data?.signedUrl ?? null : null;
  return { ok: true, item: { id: res.data.id, d: res.data.description, p: Number(res.data.unit_price), img: res.data.image_path, url } };
}

export async function archiveItem(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  await supabase.from("items").update({ active: false }).eq("id", String(formData.get("id")));
  revalidatePath("/office/price-list");
}

export async function savePricingLevels(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const n = (k: string, d: number) => { const v = Number(formData.get(k)); return Number.isFinite(v) ? v : d; };
  await supabase.from("company_settings").update({
    markup_standard: n("markup_standard", 30), markup_level2: n("markup_level2", 50),
    level2_name: String(formData.get("level2_name") ?? "").trim() || "50%",
  }).eq("id", true);
  revalidatePath("/office/price-list");
}
