"use server";

import { requireProfile } from "@/lib/auth";

export type QuickCustomerResult = { ok: true; id: string; name: string; site?: { id: string; name: string; postcode: string | null } | null } | { ok: false; error: string } | null;

/** Adds a customer from a pop-up form and hands it back, so the page can carry on with it selected. */
export async function quickAddCustomer(_prev: QuickCustomerResult, formData: FormData): Promise<QuickCustomerResult> {
  const { supabase } = await requireProfile(["office"]);
  const get = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const name = get("name");
  if (!name) return { ok: false, error: "Please enter the customer's name." };
  const postcode = get("billing_postcode")?.toUpperCase() ?? null;

  const { data, error } = await supabase.from("customers").insert({
    name, email: get("email"), accounts_email: get("accounts_email"), phone: get("phone"),
    billing_address_line1: get("billing_address_line1"), billing_address_line2: get("billing_address_line2"),
    billing_town: get("billing_town"), billing_postcode: postcode,
  }).select("id, name").single();
  if (error || !data) return { ok: false, error: error?.message ?? "Could not add the customer." };

  // Their address becomes their first site, so estimates and jobs have somewhere to point to
  let site: { id: string; name: string; postcode: string | null } | null = null;
  if (formData.get("site_same") === "on" && (get("billing_address_line1") || postcode)) {
    const r = await supabase.from("sites").insert({
      customer_id: data.id, name: get("billing_address_line1") ?? "Main site",
      address_line1: get("billing_address_line1"), address_line2: get("billing_address_line2"),
      town: get("billing_town"), postcode,
    }).select("id, name, postcode").single();
    site = r.data ?? null;
  }
  return { ok: true, id: data.id, name: data.name, site };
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
