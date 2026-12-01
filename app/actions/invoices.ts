"use server";

import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { billToFor, dueDateFor, todayLondon } from "@/lib/invoices";

async function functionError(error: unknown) {
  const ctx = (error as { context?: Response })?.context;
  if (ctx && typeof ctx.text === "function") {
    try { return (await ctx.text()) || (error as Error).message; } catch { /* fall through */ }
  }
  return (error as Error)?.message ?? "Something went wrong";
}

const enc = encodeURIComponent;

/** New draft invoice, from a job (pre-filled) or for a customer. */
export async function createInvoice(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const jobId = String(formData.get("job_id") ?? "") || null;
  let customerId = String(formData.get("customer_id") ?? "") || null;
  let siteId: string | null = null;
  let reference: string | null = null;

  if (jobId) {
    const { data: job } = await supabase.from("jobs").select("customer_id, site_id, title, quote_id").eq("id", jobId).single();
    if (!job) redirect("/office/invoices?error=Job%20not%20found");
    // Job from an estimate: choose which sections to invoice (unless a blank invoice was asked for)
    if (job!.quote_id && formData.get("blank") !== "1") {
      const { data: open } = await supabase.from("quote_lines").select("id").eq("quote_id", job!.quote_id).eq("kind", "item").eq("optional", false).is("invoice_id", null).limit(1);
      if (open?.length) redirect(`/office/invoices/from-estimate?job=${jobId}`);
    }
    customerId = job!.customer_id; siteId = job!.site_id; reference = job!.title;
  }
  if (!customerId) redirect("/office/invoices?error=Choose%20a%20customer");

  const { data: c } = await supabase.from("customers")
    .select("name, billing_address_line1, billing_address_line2, billing_town, billing_postcode").eq("id", customerId).single();
  const { data: tpl } = await supabase.from("payment_templates").select("id").eq("is_default", true).eq("active", true).maybeSingle();
  const today = todayLondon();

  const { data, error } = await supabase.from("invoices").insert({
    customer_id: customerId, job_id: jobId, site_id: siteId, reference,
    bill_to: c ? billToFor(c) : null, issue_date: today, terms: "receipt", due_date: today,
    payment_template_id: tpl?.id ?? null, status: "draft", created_by: profile.id,
  }).select("id").single();
  if (error) redirect(`${jobId ? `/office/jobs/${jobId}` : "/office/invoices"}?error=${enc(error.message)}`);
  redirect(`/office/invoices/${data!.id}`);
}

type LineIn = { kind?: string; description?: string; quantity?: number | string; unit_price?: number | string; labour_rate_id?: string | null };

export async function saveInvoice(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const back = `/office/invoices/${id}`;
  const get = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const intent = String(formData.get("intent") ?? "save");

  const issue = get("issue_date") ?? todayLondon();
  const terms = get("terms") ?? "receipt";
  const due = dueDateFor(issue, terms, get("due_date"));

  const { error } = await supabase.from("invoices").update({
    bill_to: get("bill_to"), reference: get("reference"), site_id: get("site_id"),
    issue_date: issue, terms, due_date: due, notes: get("notes"),
    payment_template_id: get("payment_template_id"),
    show_section_subtotals: formData.get("show_section_subtotals") === "on",
  }).eq("id", id);
  if (error) redirect(`${back}?error=${enc(error.message)}`);

  // Lines: replace with what's on screen
  let lines: LineIn[] = [];
  try { lines = JSON.parse(String(formData.get("lines_json") ?? "[]")); } catch { lines = []; }
  const rows = lines
    .map((l, i) => ({
      invoice_id: id, sort_order: i,
      kind: l.kind === "heading" || l.kind === "text" ? l.kind : "item",
      description: String(l.description ?? "").trim(),
      quantity: l.kind === "heading" || l.kind === "text" ? 0 : Number(l.quantity) || 0,
      unit_price: l.kind === "heading" || l.kind === "text" ? 0 : Math.round((Number(l.unit_price) || 0) * 100) / 100,
      labour_rate_id: l.kind === "heading" || l.kind === "text" ? null : l.labour_rate_id ?? null,
    }))
    .filter((l) => l.description || l.unit_price);
  const del = await supabase.from("invoice_lines").delete().eq("invoice_id", id);
  if (del.error) redirect(`${back}?error=${enc(del.error.message)}`);
  if (rows.length) {
    const ins = await supabase.from("invoice_lines").insert(rows);
    if (ins.error) redirect(`${back}?error=${enc(ins.error.message)}`);
  }

  if (intent === "preview") redirect(`/invoices/${id}/pdf`);
  if (intent === "send") {
    if (!rows.some((r) => r.kind === "item")) redirect(`${back}?error=${enc("Add at least one line before sending.")}`);
    const { error: fnError } = await supabase.functions.invoke("invoice", {
      body: { invoice_id: id, action: "send", to: get("send_to"), greeting: get("greeting"), message: get("message") },
    });
    if (fnError) redirect(`${back}?error=${enc(await functionError(fnError))}`);
    redirect(`${back}?sent=1`);
  }
  redirect(`${back}?saved=1`);
}

export async function sendReminder(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const { error } = await supabase.functions.invoke("invoice", {
    body: { invoice_id: id, action: "reminder", to: String(formData.get("send_to") ?? ""), greeting: String(formData.get("greeting") ?? "") },
  });
  if (error) redirect(`/office/invoices/${id}?error=${enc(await functionError(error))}`);
  redirect(`/office/invoices/${id}?reminded=1`);
}

export async function recordPayment(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const amount = Math.round(Number(formData.get("amount")) * 100) / 100;
  if (!amount) redirect(`/office/invoices/${id}?error=${enc("Enter the amount paid")}`);
  const paidOn = String(formData.get("paid_on") || todayLondon());
  const method = String(formData.get("method") ?? "").trim() || null;
  const { error } = await supabase.from("invoice_payments").insert({
    invoice_id: id, amount, paid_on: paidOn, method, note: String(formData.get("note") ?? "").trim() || null, created_by: profile.id,
  });
  if (error) redirect(`/office/invoices/${id}?error=${enc(error.message)}`);
  await supabase.from("invoice_events").insert({
    invoice_id: id, kind: "payment", created_by: profile.id,
    detail: `Payment of £${amount.toFixed(2)} recorded (${paidOn}${method ? `, ${method}` : ""})`,
  });
  redirect(`/office/invoices/${id}?paid=1`);
}

export async function deletePayment(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const paymentId = String(formData.get("payment_id"));
  const { data: p } = await supabase.from("invoice_payments").select("amount, paid_on").eq("id", paymentId).single();
  await supabase.from("invoice_payments").delete().eq("id", paymentId).eq("invoice_id", id);
  if (p) await supabase.from("invoice_events").insert({ invoice_id: id, kind: "payment", created_by: profile.id, detail: `Payment of £${Number(p.amount).toFixed(2)} (${p.paid_on}) removed` });
  redirect(`/office/invoices/${id}`);
}

export async function voidInvoice(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  await supabase.from("invoices").update({ status: "void" }).eq("id", id);
  await supabase.from("invoice_events").insert({ invoice_id: id, kind: "void", created_by: profile.id, detail: "Invoice voided" });
  redirect(`/office/invoices/${id}`);
}

export async function deleteDraftInvoice(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const { data: inv } = await supabase.from("invoices").select("job_id").eq("id", id).single();
  await supabase.from("invoices").delete().eq("id", id).eq("status", "draft").is("sent_at", null);
  redirect(inv?.job_id ? `/office/jobs/${inv.job_id}` : "/office/invoices");
}
