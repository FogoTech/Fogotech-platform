// Invoice and estimate PDFs, sending and invoice reminders. Office staff only (checked below); the service key does the rest.
import { createClient } from "jsr:@supabase/supabase-js@2";
import * as PDFLib from "npm:pdf-lib@1.17.1";
import { buildInvoicePdf, gbp, ukDate } from "./pdf.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const SITE_URL = Deno.env.get("SITE_URL") ?? "https://portal.fogotech.co.uk";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function b64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// deno-lint-ignore no-explicit-any
function signature(s: any) {
  const line = (label: string, v?: string | null) => (v ? `<div>${label}: ${esc(v)}</div>` : "");
  const address = String(s?.address ?? "").split(/\n+/).map((x: string) => x.trim()).filter(Boolean).join(", ");
  return `<table cellpadding="0" cellspacing="0" style="margin-top:16px"><tr><td style="font-family:Calibri,Arial,sans-serif;font-size:14px;line-height:1.45;color:#18803a">
    <img src="https://www.fogotech.co.uk/brand/email-signature.png" width="160" alt="FogoTech" style="display:block;margin-bottom:8px">
    <div style="font-weight:bold;font-size:16px">FogoTech Ltd</div>
    ${line("Phone", s?.phone)}${line("Email", s?.email)}
    <div>Web: <a href="https://www.fogotech.co.uk" style="color:#18803a;text-decoration:none">www.fogotech.co.uk</a></div>
    ${address ? `<div style="font-weight:bold;color:#15201a">${esc(address)}</div>` : ""}
  </td></tr></table>`;
}

const wrapEmail = (body: string) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#15201a;background:#ffffff">
  <img src="https://www.fogotech.co.uk/brand/email-header.png" width="560" alt="FogoTech" style="display:block;width:100%;max-width:560px;height:auto;border:0">
  <div style="padding:20px 24px;border:1px solid #e4e2d6;border-top:0">${body}</div></div>`;

const logoBytes = async () => {
  const r = await fetch("https://www.fogotech.co.uk/brand/email-signature.png").catch(() => null);
  return r && r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
};

/** Extra files the office attached to this document (ticked "Send"). */
async function extraFiles(col: "invoice_id" | "quote_id", id: string) {
  const { data } = await admin.from("document_attachments").select("bucket, path, filename").eq(col, id).eq("send_with", true).order("created_at");
  const out: { filename: string; content: string }[] = [];
  let total = 0;
  for (const a of data ?? []) {
    const { data: f } = await admin.storage.from(a.bucket).download(a.path);
    if (!f) continue;
    const bytes = new Uint8Array(await f.arrayBuffer());
    total += bytes.length;
    if (total > 30_000_000) throw new Error("The attachments are too big to email (over 30 MB) – untick some and try again");
    out.push({ filename: a.filename, content: b64(bytes) });
  }
  return out;
}
const alsoAttached = (extra: { filename: string }[]) =>
  extra.length ? `<p>We&#39;ve also attached: ${extra.map((e) => esc(e.filename)).join(", ")}.</p>` : "";

async function sendEmail(to: string[], cc: string, subject: string, html: string, filename: string, bytes: Uint8Array, extra: { filename: string; content: string }[] = []) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `FogoTech <${cc}>`, to, bcc: [cc], reply_to: cc, subject, html, attachments: [{ filename, content: b64(bytes) }, ...extra] }),
  });
  if (!res.ok) throw new Error(`Email failed (${res.status}): ${await res.text()}`);
}

/** Estimate PDF (and email when action = "send"). */
async function estimate(id: string, action: string, to: unknown, greeting: unknown, message: unknown, userId: string) {
  const { data: q } = await admin.from("quotes")
    .select("*, customers(name, email), sites(name, address_line1, address_line2, town, postcode)").eq("id", id).maybeSingle();
  if (!q) return new Response("Estimate not found", { status: 404 });
  const [{ data: lines }, { data: settings }, logo] = await Promise.all([
    admin.from("quote_lines").select("kind, description, quantity, unit_price, line_total, image_path, show_image, optional, optional_label").eq("quote_id", id).order("sort_order"),
    admin.from("company_settings").select("*").maybeSingle(),
    logoBytes(),
  ]);
  // deno-lint-ignore no-explicit-any
  const x = q as any;
  // Pictures the office chose to show on the estimate
  const pics = new Map<string, Uint8Array>();
  for (const l of lines ?? []) {
    if (!l.show_image || !l.image_path || pics.has(l.image_path)) continue;
    const { data } = await admin.storage.from("item-images").download(l.image_path);
    if (data) pics.set(l.image_path, new Uint8Array(await data.arrayBuffer()));
  }
  const bytes = await buildInvoicePdf(PDFLib, {
    kind: "estimate", sectionSubtotals: !!q.show_section_subtotals,
    estimate: { validDays: q.valid_days ?? 30, terms: q.terms ?? settings?.estimate_terms ?? null },
    invoice: { invoice_number: q.quote_number, issue_date: q.issue_date, due_date: q.valid_until, terms: null, bill_to: q.bill_to,
      reference: q.reference, notes: q.notes, total: Number(q.total), amount_paid: 0, status: q.status },
    lines: (lines ?? []).map((l) => ({ ...l, quantity: Number(l.quantity), unit_price: Number(l.unit_price), line_total: Number(l.line_total),
      image: l.show_image && l.image_path ? pics.get(l.image_path) ?? null : null })),
    site: x.sites, jobNumber: null, customerName: x.customers?.name ?? "", template: null,
    company: { address: settings?.address ?? null, phone: settings?.phone ?? null, email: settings?.email ?? null }, logo,
  });
  const path = `estimates/${id}/${q.quote_number}.pdf`;
  const up = await admin.storage.from("invoices").upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (up.error) throw up.error;
  await admin.from("quotes").update({ pdf_path: path }).eq("id", id);
  if (action !== "send") return Response.json({ ok: true, path });

  const recipients = String(to ?? "").split(/[;,\s]+/).map((s) => s.trim()).filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
  if (!recipients.length) return new Response("Please enter a valid email address", { status: 400 });
  if (!RESEND_API_KEY) return new Response("Email isn't set up", { status: 500 });
  const officeEmail = settings?.email ?? "office@fogotech.co.uk";
  const extra = String(message ?? "").trim() ? `<p style="white-space:pre-wrap">${esc(String(message).trim())}</p>` : "";
  const files = await extraFiles("quote_id", id);
  const html = wrapEmail(`<p>${esc(String(greeting ?? "").trim() || "Hi,")}</p>
    <p>Thank you for your enquiry. Please find attached our estimate <strong>${esc(q.quote_number)}</strong>${q.reference ? ` for ${esc(q.reference)}` : ""},
    totalling <strong>&pound;${gbp(Number(q.total))}</strong>.</p>${alsoAttached(files)}${extra}
    <p>This estimate is valid until ${esc(ukDate(q.valid_until))}.</p>
    <p><a href="${SITE_URL}/e/${q.public_token}" style="background:#18803a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;display:inline-block">View and accept online</a></p>
    <p>You can accept${(lines ?? []).some((l) => l.optional) ? ", choose any optional items" : ""} or decline using the button above, or simply reply to this email.</p>
    <p>If you have any questions, please don&#39;t hesitate to get in touch.</p>
    <p>Kind regards,</p>${signature(settings)}`);
  await sendEmail(recipients, officeEmail, `Estimate ${q.quote_number} from FogoTech Ltd${q.reference ? ` \u2013 ${q.reference}` : ""}`, html, `${q.quote_number}.pdf`, bytes, files);
  await admin.from("quotes").update({
    sent_at: q.sent_at ?? new Date().toISOString(), sent_to: recipients.join(", "), status: q.status === "draft" ? "sent" : q.status,
  }).eq("id", id);
  await admin.from("quote_events").insert({ quote_id: id, kind: "sent", created_by: userId, detail: `${q.sent_at ? "Re-sent" : "Sent"} to ${recipients.join(", ")}` });
  return Response.json({ ok: true });
}

Deno.serve(async (req) => {
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { invoice_id, estimate_id, action, to, greeting, message } = await req.json();
    if (!invoice_id && !estimate_id) return new Response("missing invoice_id", { status: 400 });

    const { data: me } = await admin.auth.getUser(token);
    if (!me?.user) return new Response("Please sign in again", { status: 401 });
    const { data: profile } = await admin.from("profiles").select("role, active").eq("id", me.user.id).maybeSingle();
    if (!profile?.active || profile.role !== "office") return new Response("not allowed", { status: 403 });
    if (estimate_id) return await estimate(estimate_id, action, to, greeting, message, me.user.id);

    const { data: inv } = await admin.from("invoices")
      .select("*, customers(name, email), jobs(job_number), sites(name, address_line1, address_line2, town, postcode)")
      .eq("id", invoice_id).maybeSingle();
    if (!inv) return new Response("Invoice not found", { status: 404 });
    const [{ data: lines }, { data: settings }, tplRes, logoRes, { data: pays }] = await Promise.all([
      admin.from("invoice_lines").select("kind, description, quantity, unit_price, line_total").eq("invoice_id", invoice_id).order("sort_order"),
      admin.from("company_settings").select("*").maybeSingle(),
      inv.payment_template_id
        ? admin.from("payment_templates").select("*").eq("id", inv.payment_template_id).maybeSingle()
        : admin.from("payment_templates").select("*").eq("is_default", true).maybeSingle(),
      fetch("https://www.fogotech.co.uk/brand/email-signature.png").catch(() => null),
      admin.from("invoice_payments").select("paid_on, amount, is_deposit").eq("invoice_id", invoice_id).order("paid_on"),
    ]);
    const isPf = inv.kind === "proforma";
    const docWord = isPf ? "pro-forma" : "invoice";
    const logo = logoRes && logoRes.ok ? new Uint8Array(await logoRes.arrayBuffer()) : null;
    // deno-lint-ignore no-explicit-any
    const x = inv as any;

    const bytes = await buildInvoicePdf(PDFLib, {
      kind: isPf ? "proforma" : "invoice", sectionSubtotals: !!inv.show_section_subtotals,
      payments: (pays ?? []).map((p) => ({ paid_on: p.paid_on, amount: Number(p.amount), is_deposit: !!p.is_deposit })),
      invoice: { ...inv, total: Number(inv.total), amount_paid: Number(inv.amount_paid) },
      lines: (lines ?? []).map((l) => ({ ...l, quantity: Number(l.quantity), unit_price: Number(l.unit_price), line_total: Number(l.line_total) })),
      site: x.sites, jobNumber: x.jobs?.job_number ?? null, customerName: x.customers?.name ?? "",
      template: tplRes.data ?? null, company: { address: settings?.address ?? null, phone: settings?.phone ?? null, email: settings?.email ?? null }, logo,
    });
    const path = `${invoice_id}/${inv.invoice_number}.pdf`;
    const up = await admin.storage.from("invoices").upload(path, bytes, { contentType: "application/pdf", upsert: true });
    if (up.error) throw up.error;
    await admin.from("invoices").update({ pdf_path: path }).eq("id", invoice_id);
    if (action !== "send" && action !== "reminder") return Response.json({ ok: true, path });

    if (inv.status === "void") return new Response(`This ${docWord} is void`, { status: 400 });
    const recipients = String(to ?? "").split(/[;,\s]+/).map((s) => s.trim()).filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
    if (!recipients.length) return new Response("Please enter a valid email address", { status: 400 });
    if (!RESEND_API_KEY) return new Response("Email isn't set up", { status: 500 });

    const officeEmail = settings?.email ?? "office@fogotech.co.uk";
    const amountDue = Number(inv.total) - Number(inv.amount_paid);
    const dueText = inv.terms === "receipt" || !inv.terms ? "due on receipt" : `due by ${ukDate(inv.due_date)}`;
    const hi = `<p>${esc(String(greeting ?? "").trim() || "Hi,")}</p>`;
    const extra = String(message ?? "").trim() ? `<p style="white-space:pre-wrap">${esc(String(message).trim())}</p>` : "";
    const files = await extraFiles("invoice_id", invoice_id);
    let subject: string, html: string;
    if (action === "reminder") {
      if (amountDue <= 0) return new Response(`Nothing is outstanding on this ${docWord}`, { status: 400 });
      subject = `REMINDER: ${inv.invoice_number} is still outstanding`;
      html = wrapEmail(`${hi}
        <p>This is a friendly reminder that ${docWord} <strong>${esc(inv.invoice_number)}</strong>${inv.reference ? ` (${esc(inv.reference)})` : ""}
        for <strong>&pound;${gbp(amountDue)}</strong>${inv.terms === "receipt" ? " is still outstanding" : ` was due on ${esc(ukDate(inv.due_date))} and is still outstanding`}.</p>
        <p>A copy of the ${docWord} is attached, with our bank details at the bottom.</p>${alsoAttached(files)}${extra}
        <p>If you have already made payment, please disregard this reminder, and thank you.</p>
        <p>Kind regards,</p>${signature(settings)}`);
    } else {
      subject = `${isPf ? "Pro-forma" : "Invoice"} ${inv.invoice_number} from FogoTech Ltd${inv.reference ? ` \u2013 ${inv.reference}` : ""}`;
      html = wrapEmail(`${hi}
        <p>Please find attached ${isPf ? "pro-forma invoice" : "invoice"} <strong>${esc(inv.invoice_number)}</strong>${inv.reference ? ` for ${esc(inv.reference)}` : ""},
        for <strong>&pound;${gbp(amountDue)}</strong>, ${dueText}.</p>
        ${isPf ? "<p>This is a request for payment in advance. Once the work is complete we'll send the final invoice, with this payment deducted.</p>" : ""}
        <p>Our bank details are at the bottom of the ${docWord}.</p>${alsoAttached(files)}${extra}
        <p>If you have any questions, please don&#39;t hesitate to get in touch.</p>
        <p>Kind regards,</p>${signature(settings)}`);
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `FogoTech <${officeEmail}>`, to: recipients, bcc: [officeEmail], reply_to: officeEmail, subject, html,
        attachments: [{ filename: `${inv.invoice_number}.pdf`, content: b64(bytes) }, ...files],
      }),
    });
    if (!res.ok) throw new Error(`Email failed (${res.status}): ${await res.text()}`);

    if (action === "send") {
      await admin.from("invoices").update({
        sent_at: inv.sent_at ?? new Date().toISOString(), sent_to: recipients.join(", "),
        status: inv.status === "draft" ? "sent" : inv.status,
      }).eq("id", invoice_id);
    }
    await admin.from("invoice_events").insert({
      invoice_id, kind: action === "send" ? "sent" : "reminder", created_by: me.user.id,
      detail: `${action === "send" ? (inv.sent_at ? "Re-sent" : "Sent") : "Reminder sent"} to ${recipients.join(", ")}`,
    });
    return Response.json({ ok: true });
  } catch (err) {
    console.error(err);
    return new Response(err instanceof Error ? err.message : String(err), { status: 500 });
  }
});
