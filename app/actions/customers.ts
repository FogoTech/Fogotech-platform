"use server";

import { requireProfile } from "@/lib/auth";

export type QuickCustomerResult = { ok: true; id: string; name: string } | { ok: false; error: string } | null;

/** Adds a customer from a pop-up form and hands it back, so the page can carry on with it selected. */
export async function quickAddCustomer(_prev: QuickCustomerResult, formData: FormData): Promise<QuickCustomerResult> {
  const { supabase } = await requireProfile(["office"]);
  const get = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const name = get("name");
  if (!name) return { ok: false, error: "Please enter the customer's name." };
  const postcode = get("billing_postcode")?.toUpperCase() ?? null;

  const { data, error } = await supabase.from("customers").insert({
    name, email: get("email"), phone: get("phone"),
    billing_address_line1: get("billing_address_line1"), billing_address_line2: get("billing_address_line2"),
    billing_town: get("billing_town"), billing_postcode: postcode,
  }).select("id, name").single();
  if (error || !data) return { ok: false, error: error?.message ?? "Could not add the customer." };

  // Their address becomes their first site, so estimates and jobs have somewhere to point to
  if (formData.get("site_same") === "on" && (get("billing_address_line1") || postcode)) {
    await supabase.from("sites").insert({
      customer_id: data.id, name: get("billing_address_line1") ?? "Main site",
      address_line1: get("billing_address_line1"), address_line2: get("billing_address_line2"),
      town: get("billing_town"), postcode,
    });
  }
  return { ok: true, id: data.id, name: data.name };
}

export type QuickSiteResult = { ok: true; id: string; name: string; postcode: string | null } | { ok: false; error: string } | null;

/** Adds a site for a customer from a pop-up form. */
export async function quickAddSite(_prev: QuickSiteResult, formData: FormData): Promise<QuickSiteResult> {
  const { supabase } = await requireProfile(["office"]);
  const get = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const customerId = get("customer_id");
  const name = get("name") ?? get("address_line1");
  if (!customerId) return { ok: false, error: "No customer chosen." };
  if (!name) return { ok: false, error: "Please give the site a name or address." };
  const { data, error } = await supabase.from("sites").insert({
    customer_id: customerId, name, address_line1: get("address_line1"), address_line2: get("address_line2"),
    town: get("town"), postcode: get("postcode")?.toUpperCase() ?? null, access_notes: get("access_notes"),
  }).select("id, name, postcode").single();
  if (error || !data) return { ok: false, error: error?.message ?? "Could not add the site." };
  return { ok: true, id: data.id, name: data.name, postcode: data.postcode };
}

export type QuickItemResult = { ok: true; d: string; p: number } | { ok: false; error: string } | null;

/** Adds an item to FogoTech's price list from a pop-up form. */
export async function quickAddItem(_prev: QuickItemResult, formData: FormData): Promise<QuickItemResult> {
  const { supabase } = await requireProfile(["office"]);
  const get = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const description = get("description");
  if (!description) return { ok: false, error: "Please enter a description." };
  const price = Math.round((Number(get("unit_price")) || 0) * 100) / 100;
  const cost = get("cost_price") ? Math.round((Number(get("cost_price")) || 0) * 100) / 100 : null;
  const { error } = await supabase.from("items").insert({
    code: get("code"), name: description.split("\n")[0].slice(0, 120), description, unit_price: price, cost_price: cost, vat_rate: 0, active: true,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, d: description, p: price };
}
