"use server";

import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { billToFor, dueDateFor, todayLondon } from "@/lib/invoices";
import { applyDeposits } from "@/lib/deposits";
import { sectionsOf } from "@/lib/estimates";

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
  // Deposits already paid on pro-formas for this job come off automatically
  await applyDeposits(supabase, data!.id, profile.id).catch(() => 0);
  redirect(`/office/invoices/${data!.id}`);
}

/** New pro-forma (PF-…): a deposit amount, or chosen sections of an estimate. */
export async function createProforma(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const quoteId = get("quote_id") || null;
  const jobId = get("job_id") || null;
  const mode = ["sections", "lines"].includes(get("mode")) ? get("mode") : "deposit";
  const back = `/office/invoices/proforma?${quoteId ? `quote=${quoteId}` : `job=${jobId}`}`;

  const { data: job } = jobId
    ? await supabase.from("jobs").select("id, customer_id, site_id, title, quote_id").eq("id", jobId).maybeSingle()
    : { data: null };
  const qid = quoteId ?? job?.quote_id ?? null;
  const { data: q } = qid
    ? await supabase.from("quotes").select("id, quote_number, reference, bill_to, customer_id, site_id, total").eq("id", qid).maybeSingle()
    : { data: null };
  const customerId = q?.customer_id ?? job?.customer_id;
  if (!customerId) redirect("/office/invoices?error=" + enc("Estimate or job not found"));
  let linkedJob = job?.id ?? null;
  if (!linkedJob && q) {
    const { data: j } = await supabase.from("jobs").select("id").eq("quote_id", q.id).order("created_at").limit(1);
    linkedJob = j?.[0]?.id ?? null;
  }

  // The lines
  const rows: { kind: string; description: string | null; quantity: number; unit_price: number; labour_rate_id?: string | null }[] = [];
  let summary = "";
  if (mode === "deposit") {
    const pct = Number(get("percent"));
    // a "%" button wins over a typed amount
    const amount = pct > 0 && q ? Math.round(Number(q.total) * pct) / 100 : Math.round(Number(get("amount").replace(/[£,\s]/g, "")) * 100) / 100;
    if (!(amount > 0)) redirect(`${back}&error=${enc("Enter the deposit amount (or a percentage)")}`);
    const description = get("description") || (q ? `Upfront payment / Deposit towards goods as per Estimate no. ${q.quote_number}` : "Upfront payment / Deposit");
    rows.push({ kind: "item", description, quantity: 1, unit_price: amount });
    summary = `deposit of £${amount.toFixed(2)}`;
  } else {
    if (!q) redirect(`${back}&error=${enc("There's no estimate to take lines from")}`);
    const { data: lines } = await supabase.from("quote_lines").select("id, kind, description, quantity, unit_price, line_total, labour_rate_id, optional")
      .eq("quote_id", q!.id).order("sort_order");
    const all = sectionsOf(lines ?? []);
    // Old form ticked whole sections; the new one ticks single lines
    const chosenSections = new Set(formData.getAll("section").map(String));
    const chosenLines = new Set(formData.getAll("line").map(String));
    const picked = all.map((s, i) => ({ heading: s.heading, lines: mode === "sections" ? (chosenSections.has(String(i)) ? s.lines : []) : s.lines.filter((l) => chosenLines.has(l.id)) }))
      .filter((s) => s.lines.some((l) => l.kind === "item"));
    if (!picked.length) redirect(`${back}&error=${enc("Tick at least one line with a price")}`);
    for (const s of picked) {
      if (s.heading) rows.push({ kind: "heading", description: s.heading.description, quantity: 0, unit_price: 0 });
      for (const l of s.lines) rows.push({ kind: l.kind, description: l.description, quantity: l.kind === "item" ? Number(l.quantity) : 0, unit_price: l.kind === "item" ? Number(l.unit_price) : 0, labour_rate_id: l.labour_rate_id ?? null });
    }
    const whole = picked.every((s) => s.lines.length === all.find((a) => a.heading === s.heading)?.lines.length);
    const n = picked.reduce((a, s) => a + s.lines.filter((l) => l.kind === "item").length, 0);
    summary = whole ? picked.map((s) => s.heading?.description ?? "general items").join(", ") : `${n} line${n === 1 ? "" : "s"} from the estimate`;
  }

  const { data: c } = await supabase.from("customers").select("name, billing_address_line1, billing_address_line2, billing_town, billing_postcode").eq("id", customerId!).single();
  const { data: tpl } = await supabase.from("payment_templates").select("id").eq("is_default", true).eq("active", true).maybeSingle();
  const today = todayLondon();
  const { data: pf, error } = await supabase.from("invoices").insert({
    kind: "proforma", customer_id: customerId, job_id: linkedJob, quote_id: q?.id ?? null, site_id: q?.site_id ?? job?.site_id ?? null,
    reference: q?.reference ?? job?.title ?? null, bill_to: q?.bill_to ?? (c ? billToFor(c) : null),
    issue_date: today, terms: "receipt", due_date: today, payment_template_id: tpl?.id ?? null,
    show_section_subtotals: mode !== "deposit" && rows.some((r) => r.kind === "heading"), status: "draft", created_by: profile.id,
  }).select("id, invoice_number").single();
  if (error) redirect(`${back}&error=${enc(error.message)}`);
  const ins = await supabase.from("invoice_lines").insert(rows.map((r, i) => ({ ...r, invoice_id: pf!.id, sort_order: i })));
  if (ins.error) redirect(`/office/invoices/${pf!.id}?error=${enc(ins.error.message)}`);
  await supabase.from("invoice_events").insert({ invoice_id: pf!.id, kind: "created", created_by: profile.id, detail: `Pro-forma created${q ? ` from ${q.quote_number}` : ""} – ${summary}` });
  if (q) await supabase.from("quote_events").insert({ quote_id: q.id, kind: "proforma", created_by: profile.id, detail: `${pf!.invoice_number} raised – ${summary}` });
  redirect(`/office/invoices/${pf!.id}`);
}

/** Deduct chosen pro-forma deposits on this invoice. */
export async function deductDeposits(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const ids = formData.getAll("payment_id").map(String);
  if (!ids.length) redirect(`/office/invoices/${id}`);
  try { await applyDeposits(supabase, id, profile.id, ids); }
  catch (e) { redirect(`/office/invoices/${id}?error=${enc((e as Error).message)}`); }
  redirect(`/office/invoices/${id}?deducted=1`);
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

/** One tap: the whole amount still due, paid today. */
export async function markPaid(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const back = String(formData.get("back") ?? "") === "list" ? "/office/invoices" : null;
  const { data: inv } = await supabase.from("invoices").select("kind, status, total, amount_paid").eq("id", id).single();
  const due = inv ? Math.round((Number(inv.total) - Number(inv.amount_paid)) * 100) / 100 : 0;
  if (!inv || inv.status === "void" || due <= 0) redirect(back ?? `/office/invoices/${id}`);
  const paidOn = todayLondon();
  const method = String(formData.get("method") ?? "").trim() || "Bank transfer";
  const { error } = await supabase.from("invoice_payments").insert({ invoice_id: id, amount: due, paid_on: paidOn, method, created_by: profile.id });
  if (error) redirect(`/office/invoices/${id}?error=${enc(error.message)}`);
  await supabase.from("invoice_events").insert({
    invoice_id: id, kind: "payment", created_by: profile.id,
    detail: `Marked as paid – £${due.toFixed(2)} (${paidOn}, ${method})`,
  });
  redirect(back ? `${back}?paid=1` : `/office/invoices/${id}?paid=1`);
}

export async function deletePayment(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const paymentId = String(formData.get("payment_id"));
  const { data: p } = await supabase.from("invoice_payments").select("amount, paid_on, is_deposit").eq("id", paymentId).single();
  const { error } = await supabase.from("invoice_payments").delete().eq("id", paymentId).eq("invoice_id", id);
  if (error) redirect(`/office/invoices/${id}?error=${enc(error.code === "23503" ? "This payment has been deducted on a final invoice – remove it there first." : error.message)}`);
  if (p) await supabase.from("invoice_events").insert({ invoice_id: id, kind: "payment", created_by: profile.id, detail: `${p.is_deposit ? "Deposit" : "Payment"} of £${Number(p.amount).toFixed(2)} (${p.paid_on}) removed` });
  redirect(`/office/invoices/${id}`);
}

export async function voidInvoice(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const { data: inv } = await supabase.from("invoices").select("kind").eq("id", id).single();
  if (inv?.kind === "proforma") {
    const { data: pays } = await supabase.from("invoice_payments").select("id").eq("invoice_id", id);
    const { data: used } = pays?.length ? await supabase.from("invoice_payments").select("id").in("source_payment_id", pays.map((p) => p.id)) : { data: [] };
    if (used?.length) redirect(`/office/invoices/${id}?error=${enc("Its deposit has been deducted on a final invoice – remove it there first.")}`);
  } else {
    // free up any deposits so they can go on another invoice
    const { data: deps } = await supabase.from("invoice_payments").delete().eq("invoice_id", id).eq("is_deposit", true).select("id");
    if (deps?.length) await supabase.from("invoice_events").insert({ invoice_id: id, kind: "payment", created_by: profile.id, detail: "Deposits released so they can go on another invoice" });
  }
  await supabase.from("invoices").update({ status: "void" }).eq("id", id);
  await supabase.from("invoice_events").insert({ invoice_id: id, kind: "void", created_by: profile.id, detail: inv?.kind === "proforma" ? "Pro-forma voided" : "Invoice voided" });
  redirect(`/office/invoices/${id}`);
}

export async function deleteDraftInvoice(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const { data: inv } = await supabase.from("invoices").select("job_id").eq("id", id).single();
  const { error } = await supabase.from("invoices").delete().eq("id", id).eq("status", "draft").is("sent_at", null);
  if (error) redirect(`/office/invoices/${id}?error=${enc(error.code === "23503" ? "A deposit on this draft has been deducted on a final invoice – remove it there first." : error.message)}`);
  redirect(inv?.job_id ? `/office/jobs/${inv.job_id}` : "/office/invoices");
}
