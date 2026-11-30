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

export async function saveRate(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id") ?? "") || null;
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const row = { name, rate: Math.round((Number(formData.get("rate")) || 0) * 100) / 100, unit: String(formData.get("unit") ?? "hour") };
  if (id) await supabase.from("labour_rates").update(row).eq("id", id);
  else await supabase.from("labour_rates").insert({ ...row, sort_order: 99 });
  revalidatePath("/office/price-list");
}

export async function archiveRate(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  await supabase.from("labour_rates").update({ active: false }).eq("id", String(formData.get("id")));
  revalidatePath("/office/price-list");
}

export type SaveKitResult = { ok: true } | { ok: false; error: string } | null;

/** Saves a kit (bundle of items and time) from the kit pop-up. */
export async function saveKit(_prev: SaveKitResult, formData: FormData): Promise<SaveKitResult> {
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id") ?? "") || null;
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { ok: false, error: "Please give the kit a name." };
  let lines: { kind?: string; description?: string; quantity?: string; unit_price?: string; labour_rate_id?: string | null }[] = [];
  try { lines = JSON.parse(String(formData.get("lines_json") ?? "[]")); } catch { lines = []; }
  const rows = lines.filter((l) => (l.kind ?? "item") === "item" && String(l.description ?? "").trim()).map((l, i) => ({
    line_type: l.labour_rate_id ? "time" : "item", labour_rate_id: l.labour_rate_id ?? null,
    description: String(l.description).trim(), quantity: Number(l.quantity) || 1,
    unit_price: Math.round((Number(l.unit_price) || 0) * 100) / 100, sort_order: i,
  }));
  if (!rows.length) return { ok: false, error: "Add at least one item or time line." };
  const description = String(formData.get("description") ?? "").trim() || null;
  let kitId = id;
  if (id) {
    const { error } = await supabase.from("kits").update({ name, description }).eq("id", id);
    if (error) return { ok: false, error: error.message };
    await supabase.from("kit_lines").delete().eq("kit_id", id);
  } else {
    const { data, error } = await supabase.from("kits").insert({ name, description }).select("id").single();
    if (error || !data) return { ok: false, error: error?.message ?? "Could not save the kit." };
    kitId = data.id;
  }
  const { error } = await supabase.from("kit_lines").insert(rows.map((r) => ({ ...r, kit_id: kitId })));
  if (error) return { ok: false, error: error.message };
  revalidatePath("/office/price-list");
  return { ok: true };
}

export async function archiveKit(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  await supabase.from("kits").update({ active: false }).eq("id", String(formData.get("id")));
  revalidatePath("/office/price-list");
}
