"use server";

import { applyDeposits } from "@/lib/deposits";

import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { billToFor, todayLondon } from "@/lib/invoices";
import { addDays, sectionsOf } from "@/lib/estimates";

const enc = encodeURIComponent;

async function functionError(error: unknown) {
  const ctx = (error as { context?: Response })?.context;
  if (ctx && typeof ctx.text === "function") {
    try { return (await ctx.text()) || (error as Error).message; } catch { /* fall through */ }
  }
  return (error as Error)?.message ?? "Something went wrong";
}

/** New draft estimate for a customer, or pre-filled from a job, site or enquiry's customer. */
export async function createEstimate(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const jobId = String(formData.get("job_id") ?? "") || null;
  const siteIdIn = String(formData.get("site_id") ?? "") || null;
  let customerId = String(formData.get("customer_id") ?? "") || null;
  let siteId: string | null = siteIdIn;
  let reference: string | null = null;

  if (jobId) {
    const { data: job } = await supabase.from("jobs").select("customer_id, site_id, title").eq("id", jobId).single();
    if (job) { customerId = job.customer_id; siteId = job.site_id; reference = job.title; }
  } else if (siteIdIn) {
    const { data: site } = await supabase.from("sites").select("customer_id").eq("id", siteIdIn).single();
    if (site) customerId = site.customer_id;
  }
  if (!customerId) redirect("/office/estimates?error=Choose%20a%20customer");
  if (!siteId) {
    const { data: only } = await supabase.from("sites").select("id").eq("customer_id", customerId).limit(2);
    if (only?.length === 1) siteId = only[0].id;
  }

  const [{ data: c }, { data: settings }] = await Promise.all([
    supabase.from("customers").select("name, billing_address_line1, billing_address_line2, billing_town, billing_postcode").eq("id", customerId).single(),
    supabase.from("company_settings").select("estimate_terms").maybeSingle(),
  ]);
  const today = todayLondon();
  const { data, error } = await supabase.from("quotes").insert({
    customer_id: customerId, site_id: siteId, reference, title: reference, bill_to: c ? billToFor(c) : null,
    issue_date: today, valid_days: 30, valid_until: addDays(today, 30), terms: settings?.estimate_terms ?? null,
    status: "draft", created_by: profile.id,
  }).select("id").single();
  if (error) redirect(`/office/estimates?error=${enc(error.message)}`);
  redirect(`/office/estimates/${data!.id}`);
}

type LineIn = { kind?: string; description?: string; quantity?: number | string; unit_price?: number | string; image_path?: string | null; show_image?: boolean; labour_rate_id?: string | null; optional?: boolean; optional_label?: string | null };

export async function saveEstimate(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const back = `/office/estimates/${id}`;
  const get = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const intent = String(formData.get("intent") ?? "save");
  const issue = get("issue_date") ?? todayLondon();
  const days = Math.max(1, Math.min(365, Number(get("valid_days")) || 30));

  // Lines already invoiced can't be changed here (they're on an invoice)
  const { data: locked } = await supabase.from("quote_lines").select("id").eq("quote_id", id).not("invoice_id", "is", null).limit(1);
  const { error } = await supabase.from("quotes").update({
    bill_to: get("bill_to"), reference: get("reference"), title: get("reference"), site_id: get("site_id"),
    issue_date: issue, valid_days: days, valid_until: addDays(issue, days), terms: get("terms"), notes: get("notes"),
    show_section_subtotals: formData.get("show_section_subtotals") === "on",
  }).eq("id", id);
  if (error) redirect(`${back}?error=${enc(error.message)}`);

  if (!locked?.length) {
    let lines: LineIn[] = [];
    try { lines = JSON.parse(String(formData.get("lines_json") ?? "[]")); } catch { lines = []; }
    const rows = lines.map((l, i) => {
      const kind = l.kind === "heading" || l.kind === "text" ? l.kind : "item";
      return {
        quote_id: id, sort_order: i, kind, description: String(l.description ?? "").trim(),
        quantity: kind === "item" ? Number(l.quantity) || 0 : 0,
        unit_price: kind === "item" ? Math.round((Number(l.unit_price) || 0) * 100) / 100 : 0, vat_rate: 0,
        image_path: kind === "item" ? l.image_path ?? null : null, show_image: kind === "item" && !!l.image_path && !!l.show_image,
        labour_rate_id: kind === "item" ? l.labour_rate_id ?? null : null,
        optional: kind === "item" && !!l.optional,
        optional_label: kind === "item" && l.optional ? (String(l.optional_label ?? "").trim() || "Optional upgrade").slice(0, 60) : null,
      };
    }).filter((l) => l.description || l.unit_price);
    const del = await supabase.from("quote_lines").delete().eq("quote_id", id);
    if (del.error) redirect(`${back}?error=${enc(del.error.message)}`);
    if (rows.length) {
      const ins = await supabase.from("quote_lines").insert(rows);
      if (ins.error) redirect(`${back}?error=${enc(ins.error.message)}`);
    }
  }

  if (intent === "preview") redirect(`/estimates/${id}/pdf`);
  if (intent === "send") {
    const { error: fnError } = await supabase.functions.invoke("invoice", {
      body: { estimate_id: id, action: "send", to: get("send_to"), greeting: get("greeting"), message: get("message") },
    });
    if (fnError) redirect(`${back}?error=${enc(await functionError(fnError))}`);
    redirect(`${back}?sent=1`);
  }
  redirect(`${back}?saved=1${locked?.length ? "&locked=1" : ""}`);
}

/** Accept (office): marks it accepted and adds in the optional lines the customer confirmed. No job yet. */
export async function acceptEstimate(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const chosen = formData.getAll("optional").map(String);
  const { data: opts } = chosen.length
    ? await supabase.from("quote_lines").select("id, description").eq("quote_id", id).eq("optional", true).in("id", chosen)
    : { data: [] as { id: string; description: string }[] };
  if (opts?.length) await supabase.from("quote_lines").update({ optional: false }).in("id", opts.map((o) => o.id));
  await supabase.from("quotes").update({
    status: "accepted", accepted_at: new Date().toISOString(), declined_at: null, responded_via: "office",
    responded_by_name: String(formData.get("name") ?? "").trim() || null,
  }).eq("id", id);
  const added = (opts ?? []).map((o) => o.description.split("\n")[0]).join(", ");
  await supabase.from("quote_events").insert({ quote_id: id, kind: "accepted", created_by: profile.id,
    detail: `Marked accepted by the office${added ? ` – added: ${added}` : ""}` });
  redirect(`/office/estimates/${id}?accepted=1`);
}

/** Creates the job for an accepted estimate (or links an existing one) when the office is ready. */
export async function createJobFromEstimate(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const target = String(formData.get("job") ?? "new");
  const { data: q } = await supabase.from("quotes").select("*").eq("id", id).single();
  if (!q) redirect("/office/estimates");
  const { data: lines } = await supabase.from("quote_lines").select("kind, description, quantity, unit_price, line_total, optional").eq("quote_id", id).order("sort_order");
  const sections = sectionsOf((lines ?? []).filter((l) => !l.optional)).map((s) => s.heading?.description).filter(Boolean);

  let jobId = target !== "new" ? target : null;
  if (jobId) {
    const { error } = await supabase.from("jobs").update({ quote_id: id }).eq("id", jobId);
    if (error) redirect(`/office/estimates/${id}?error=${enc(error.message)}`);
  } else {
    const { data: job, error } = await supabase.from("jobs").insert({
      customer_id: q!.customer_id, site_id: q!.site_id, quote_id: id,
      title: q!.reference || `Work as per estimate ${q!.quote_number}`,
      description: [`As per estimate ${q!.quote_number} (£${Number(q!.total).toFixed(2)}).`, sections.length ? `Sections: ${sections.join(", ")}` : ""].filter(Boolean).join("\n"),
      job_type: "new_install", status: "awaiting_schedule", created_by: profile.id,
    }).select("id").single();
    if (error) redirect(`/office/estimates/${id}?error=${enc(error.message)}`);
    jobId = job!.id;
  }
  const { data: j } = await supabase.from("jobs").select("job_number").eq("id", jobId!).single();
  await supabase.from("quote_events").insert({ quote_id: id, kind: "job", created_by: profile.id, detail: `Job ${j?.job_number ?? ""} ${target === "new" ? "created" : "linked"}` });
  redirect(`/office/jobs/${jobId}`);
}

export async function declineEstimate(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const reason = String(formData.get("reason") ?? "").trim();
  await supabase.from("quotes").update({ status: "declined", declined_at: new Date().toISOString() }).eq("id", id);
  await supabase.from("quote_events").insert({ quote_id: id, kind: "declined", created_by: profile.id, detail: `Declined${reason ? `: ${reason}` : ""}` });
  redirect(`/office/estimates/${id}`);
}

export async function reopenEstimate(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const { data: q } = await supabase.from("quotes").select("sent_at").eq("id", id).single();
  await supabase.from("quotes").update({ status: q?.sent_at ? "sent" : "draft", declined_at: null, accepted_at: null }).eq("id", id);
  await supabase.from("quote_events").insert({ quote_id: id, kind: "note", created_by: profile.id, detail: "Re-opened" });
  redirect(`/office/estimates/${id}`);
}

export async function deleteDraftEstimate(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  await supabase.from("quotes").delete().eq("id", id).eq("status", "draft").is("sent_at", null);
  redirect("/office/estimates");
}

export async function copyEstimate(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const { data: q } = await supabase.from("quotes").select("*").eq("id", id).single();
  if (!q) redirect("/office/estimates");
  const today = todayLondon();
  const { data: copy, error } = await supabase.from("quotes").insert({
    customer_id: q!.customer_id, site_id: q!.site_id, reference: q!.reference, title: q!.title, bill_to: q!.bill_to,
    issue_date: today, valid_days: q!.valid_days, valid_until: addDays(today, q!.valid_days ?? 30), terms: q!.terms, notes: q!.notes,
    show_section_subtotals: q!.show_section_subtotals, status: "draft", created_by: profile.id,
  }).select("id").single();
  if (error) redirect(`/office/estimates/${id}?error=${enc(error.message)}`);
  const { data: lines } = await supabase.from("quote_lines").select("kind, description, quantity, unit_price, sort_order, image_path, show_image, labour_rate_id, optional, optional_label").eq("quote_id", id);
  if (lines?.length) await supabase.from("quote_lines").insert(lines.map((l) => ({ ...l, quote_id: copy!.id, vat_rate: 0 })));
  redirect(`/office/estimates/${copy!.id}`);
}

export async function saveEstimateTerms(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const terms = String(formData.get("estimate_terms") ?? "").trim() || null;
  await supabase.from("company_settings").update({ estimate_terms: terms }).eq("id", true);
  redirect("/office/estimates?terms=1");
}

/** Invoice chosen sections of a job's estimate (part invoicing). */
export async function invoiceFromEstimate(formData: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const jobId = String(formData.get("job_id"));
  const chosen = new Set(formData.getAll("section").map(String));
  const { data: job } = await supabase.from("jobs").select("id, customer_id, site_id, title, quote_id").eq("id", jobId).single();
  if (!job?.quote_id) redirect(`/office/jobs/${jobId}`);
  if (!chosen.size) redirect(`/office/invoices/from-estimate?job=${jobId}&error=${enc("Tick at least one section")}`);

  const { data: q } = await supabase.from("quotes").select("quote_number, reference, bill_to").eq("id", job!.quote_id!).single();
  const { data: lines } = await supabase.from("quote_lines").select("id, kind, description, quantity, unit_price, line_total, invoice_id, sort_order, labour_rate_id, optional")
    .eq("quote_id", job!.quote_id!).order("sort_order");
  const sections = sectionsOf(lines ?? []);
  const picked = sections.filter((s, i) => chosen.has(String(i)) && !s.lines.some((l) => l.invoice_id));
  if (!picked.length) redirect(`/office/invoices/from-estimate?job=${jobId}&error=${enc("Those sections are already invoiced")}`);

  const { data: tpl } = await supabase.from("payment_templates").select("id").eq("is_default", true).eq("active", true).maybeSingle();
  const { data: c } = await supabase.from("customers").select("name, billing_address_line1, billing_address_line2, billing_town, billing_postcode").eq("id", job!.customer_id).single();
  const today = todayLondon();
  const partial = picked.length < sections.filter((s) => !s.lines.some((l) => l.invoice_id)).length || sections.some((s) => s.lines.some((l) => l.invoice_id));
  const { data: inv, error } = await supabase.from("invoices").insert({
    customer_id: job!.customer_id, job_id: jobId, site_id: job!.site_id, quote_id: job!.quote_id,
    reference: q?.reference ?? job!.title, bill_to: q?.bill_to ?? (c ? billToFor(c) : null),
    issue_date: today, terms: "receipt", due_date: today, payment_template_id: tpl?.id ?? null,
    show_section_subtotals: true, status: "draft", created_by: profile.id,
    notes: partial ? `Part invoice – as per estimate ${q?.quote_number}` : `As per estimate ${q?.quote_number}`,
  }).select("id, invoice_number").single();
  if (error) redirect(`/office/jobs/${jobId}?error=${enc(error.message)}`);

  let order = 0;
  const rows: Record<string, unknown>[] = [];
  const usedIds: string[] = [];
  for (const s of picked) {
    if (s.heading) { rows.push({ invoice_id: inv!.id, kind: "heading", description: s.heading.description, quantity: 0, unit_price: 0, sort_order: order++ }); usedIds.push(s.heading.id!); }
    for (const l of s.lines) {
      rows.push({ invoice_id: inv!.id, kind: l.kind, description: l.description, quantity: l.kind === "item" ? l.quantity : 0, unit_price: l.kind === "item" ? l.unit_price : 0,
        labour_rate_id: (l as { labour_rate_id?: string | null }).labour_rate_id ?? null, sort_order: order++ });
      usedIds.push(l.id!);
    }
  }
  const ins = await supabase.from("invoice_lines").insert(rows);
  if (ins.error) redirect(`/office/invoices/${inv!.id}?error=${enc(ins.error.message)}`);
  await supabase.from("quote_lines").update({ invoice_id: inv!.id }).in("id", usedIds);
  await applyDeposits(supabase, inv!.id, profile.id).catch(() => 0);
  await supabase.from("quote_events").insert({ quote_id: job!.quote_id!, kind: "invoiced", created_by: profile.id,
    detail: `${inv!.invoice_number} raised for: ${picked.map((s) => s.heading?.description ?? "general items").join(", ")}` });
  redirect(`/office/invoices/${inv!.id}`);
}
