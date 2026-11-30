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
