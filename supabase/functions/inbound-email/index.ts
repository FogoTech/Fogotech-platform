// Emails sent to the portal's receiving address (via Resend Inbound) become enquiries.
// Two routes:
//  - direct: a customer emailed enquiries@fogotech.co.uk, which Microsoft 365 copies here
//  - forwarded: someone at FogoTech forwarded a customer's email here
import { createClient } from "jsr:@supabase/supabase-js@2";
import { findPhone, htmlToText, parseAddr, parseForward, stripSubject, trimQuoted } from "./parse.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const WEBHOOK_SECRET = Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "";
const API_KEY = Deno.env.get("RESEND_RECEIVING_KEY") ?? Deno.env.get("RESEND_API_KEY") ?? "";
const TOKEN = (Deno.env.get("INBOUND_TOKEN") ?? "").toLowerCase();
const OWN_DOMAIN = "fogotech.co.uk";
const SYSTEM = ["enquiries@fogotech.co.uk", "noreply@fogotech.co.uk"];

const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Resend signs webhooks the Svix way. */
async function verified(req: Request, body: string) {
  if (!WEBHOOK_SECRET) return false;
  const id = req.headers.get("svix-id"), ts = req.headers.get("svix-timestamp"), sig = req.headers.get("svix-signature");
  if (!id || !ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 600) return false;
  const key = await crypto.subtle.importKey("raw", unb64(WEBHOOK_SECRET.replace(/^whsec_/, "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${id}.${ts}.${body}`))));
  return sig.split(" ").some((p) => p.split(",")[1] === mac);
}

const ok = (o: Record<string, unknown>) => Response.json(o);

Deno.serve(async (req) => {
  const raw = await req.text();
  if (!(await verified(req, raw))) return new Response("bad signature", { status: 401 });
  try {
    const event = JSON.parse(raw);
    if (event.type !== "email.received") return ok({ skipped: "type" });
    const emailId = String(event.data?.email_id ?? "");
    if (!emailId) return ok({ skipped: "no id" });

    const { data: dup } = await db.from("enquiries").select("id").eq("inbound_email_id", emailId).maybeSingle();
    if (dup) return ok({ skipped: "already" });

    const res = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, { headers: { Authorization: `Bearer ${API_KEY}` } });
    if (!res.ok) { console.error("receiving api", res.status, await res.text()); return new Response("fetch failed", { status: 502 }); }
    const em = await res.json();

    // Only mail for our portal address (guards against other mail on the same receiving domain)
    const where = JSON.stringify([em.to, em.cc, em.bcc, em.received_for, event.data?.to, event.data?.received_for, em.headers]).toLowerCase();
    if (TOKEN && !where.includes(`${TOKEN}@`)) return ok({ skipped: "not our address" });

    const headers = Object.fromEntries(Object.entries(em.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    const sender = parseAddr(em.from);
    const subjectRaw = String(em.subject ?? "");
    // No loops, no auto-replies, no bounces
    if (!sender.email || SYSTEM.includes(sender.email) || /^(mailer-daemon|postmaster)@/i.test(sender.email)) return ok({ skipped: "system sender" });
    if ((headers["auto-submitted"] && headers["auto-submitted"] !== "no") || /^(automatic reply|auto(matic)?[- ]?reply|out of (the )?office|undeliverable|delivery status|returned mail)/i.test(subjectRaw)) {
      return ok({ skipped: "auto" });
    }

    const text = (em.text && String(em.text).trim()) || htmlToText(String(em.html ?? ""));
    const { data: settings } = await db.from("company_settings").select("phone").maybeSingle();
    const ourPhones = [settings?.phone ?? "", "07807382878"];

    const staffSender = sender.email.endsWith(`@${OWN_DOMAIN}`);
    let route: "direct" | "forwarded" = "direct";
    let name = sender.name, email: string | null = sender.email, subject = stripSubject(subjectRaw), body = trimQuoted(text), note = "";
    let problem = "";
    if (staffSender) {
      route = "forwarded";
      const f = parseForward(text);
      if (f && f.from.email && !f.from.email.endsWith(`@${OWN_DOMAIN}`)) {
        name = f.from.name; email = f.from.email; subject = stripSubject(f.subject ?? subjectRaw); body = trimQuoted(f.body); note = f.note;
      } else {
        problem = "Couldn't find the customer's email address in the forwarded email – check the details.";
        name = f?.from.name ?? null; email = null; body = f?.body ?? text; note = f?.note ?? "";
      }
    }
    const phone = findPhone(`${body}\n${note}`, ourPhones);

    // Existing customer?
    let customerId: string | null = null, customerName: string | null = null;
    if (email) {
      const { data: c } = await db.from("customers").select("id, name").or(`email.ilike.${email},accounts_email.ilike.${email}`).limit(1);
      if (c?.length) { customerId = c[0].id; customerName = c[0].name; }
    }
    const { data: staff } = staffSender
      ? await db.from("profiles").select("id, full_name").ilike("email", sender.email).eq("active", true).maybeSingle()
      : { data: null };

    const atts = (em.attachments ?? []).filter((a: { content_disposition?: string }) => a.content_disposition !== "inline").map((a: { filename?: string }) => a.filename).filter(Boolean);
    const message = [
      problem ? `⚠️ ${problem}` : "",
      subject ? `Subject: ${subject}` : "",
      body || "(no message)",
      atts.length ? `\n📎 Attachments: ${atts.join(", ")} – see the email in Outlook.` : "",
    ].filter(Boolean).join("\n\n").slice(0, 4000);

    const row = {
      name: (name || customerName || (email ? email.split("@")[0] : null) || "Email enquiry").slice(0, 120),
      email: email ?? (problem ? sender.email : null),
      phone: phone ? phone.slice(0, 40) : null,
      message, source: "email", status: "new", priority: "standard",
      customer_id: customerId, created_by: staff?.id ?? null,
      inbound_email_id: emailId, email_route: route,
    };
    const { data: ins, error } = await db.from("enquiries").insert(row).select("id").single();
    if (error) {
      if (error.code === "23505") return ok({ skipped: "already" });
      console.error(error); return new Response(error.message, { status: 500 });
    }
    if (note && staff?.id) await db.from("enquiry_activities").insert({ enquiry_id: ins.id, author_id: staff.id, body: note.slice(0, 2000) });
    return ok({ ok: true, enquiry: ins.id, route });
  } catch (err) {
    console.error(err);
    return new Response(String(err), { status: 500 });
  }
});
