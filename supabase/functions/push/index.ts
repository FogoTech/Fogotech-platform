// Phone notifications for the FogoTech app.
// Called by the database when something happens (looks everything up itself and sends each event once),
// or by a signed-in user to send themselves a test.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { makeVapidKeys, sendPush } from "./webpush.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const SUBJECT = "mailto:office@fogotech.co.uk";

let vapid: { privateKey: CryptoKey; publicKey: string; subject: string } | null = null;
async function getVapid() {
  if (vapid) return vapid;
  let { data } = await db.from("push_keys").select("public_key, private_jwk").eq("id", 1).maybeSingle();
  if (!data) {
    await db.from("push_keys").upsert({ id: 1, ...(await makeVapidKeys()) }, { onConflict: "id", ignoreDuplicates: true });
    ({ data } = await db.from("push_keys").select("public_key, private_jwk").eq("id", 1).single());
  }
  const privateKey = await crypto.subtle.importKey("jwk", data!.private_jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  vapid = { privateKey, publicKey: data!.public_key, subject: SUBJECT };
  return vapid;
}

type Msg = { title: string; body: string; url: string; tag?: string };

/** Each event once: returns false if it was already sent. */
async function claim(key: string) {
  const { error } = await db.from("push_log").insert({ key });
  return !error;
}

/** Office staff who want this kind of notification. */
async function officeUsers(pref: string) {
  const { data } = await db.from("profiles").select("id, notify_prefs").eq("role", "office").eq("active", true);
  return (data ?? []).filter((p) => (p.notify_prefs ?? {})[pref] !== false).map((p) => p.id as string);
}
async function wants(userId: string, pref: string) {
  const { data } = await db.from("profiles").select("active, notify_prefs").eq("id", userId).maybeSingle();
  return !!data?.active && (data.notify_prefs ?? {})[pref] !== false;
}

async function deliver(userIds: string[], msg: Msg) {
  if (!userIds.length) return { sent: 0 };
  const { data: subs } = await db.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("user_id", userIds);
  if (!subs?.length) return { sent: 0 };
  const keys = await getVapid();
  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      const r = await sendPush(s, msg, keys);
      if (r.status === 404 || r.status === 410) await db.from("push_subscriptions").delete().eq("id", s.id);
      else if (r.status >= 200 && r.status < 300) { sent++; await db.from("push_subscriptions").update({ last_sent_at: new Date().toISOString() }).eq("id", s.id); }
      else console.error("push failed", r.status, r.text);
    } catch (e) { console.error("push error", e); }
  }));
  return { sent };
}

const recent = (iso: string | null, minutes = 60) => !!iso && Date.now() - new Date(iso).getTime() < minutes * 60_000;
const money = (n: unknown) => `£${Number(n ?? 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })
  : "";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

Deno.serve(async (req) => {
  try {
    const b = await req.json().catch(() => ({}));
    const type = String(b.type ?? "");
    const id = String(b.id ?? "");

    // A signed-in user's own test
    if (type === "test") {
      const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data: me } = await db.auth.getUser(jwt);
      if (!me?.user) return Response.json({ ok: false, error: "Please sign in again" });
      const r = await deliver([me.user.id], { title: "FogoTech", body: "Notifications are working on this phone 👍", url: "/account/app", tag: "test" });
      return Response.json({ ok: r.sent > 0, sent: r.sent, error: r.sent ? undefined : "Couldn't reach this phone – try turning notifications off and on again" });
    }
    if (type === "public_key") return Response.json({ ok: true, key: (await getVapid()).publicKey });
    if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ skipped: true });

    if (type === "enquiry") {
      const { data: e } = await db.from("enquiries").select("id, name, service, work_type, postcode, source, email_route, created_by, created_at").eq("id", id).maybeSingle();
      const byEmail = e?.source === "email" && !!e?.email_route;
      if (!e || (e.source !== "website" && !byEmail) || !recent(e.created_at) || !(await claim(`enquiry:${id}`))) return Response.json({ skipped: true });
      return Response.json(await deliver((await officeUsers("enquiries")).filter((u) => u !== e.created_by), {
        title: `New enquiry – ${e.name ?? (byEmail ? "email" : "website")}`,
        body: [byEmail ? (e.email_route === "forwarded" ? "Forwarded email" : "By email") : null, e.work_type, e.service, e.postcode].filter(Boolean).join(" · ") || "From the website",
        url: `/office/enquiries/${id}`, tag: `enquiry-${id}`,
      }));
    }

    if (type === "enquiry_assigned") {
      const { data: e } = await db.from("enquiries").select("id, name, service, postcode, assigned_to").eq("id", id).maybeSingle();
      if (!e || !e.assigned_to || e.assigned_to !== b.user || !(await claim(`enquiry_assigned:${id}:${e.assigned_to}:${today()}`))) return Response.json({ skipped: true });
      if (!(await wants(e.assigned_to, "assigned"))) return Response.json({ skipped: true });
      return Response.json(await deliver([e.assigned_to], {
        title: `Enquiry assigned to you – ${e.name ?? ""}`, body: [e.service, e.postcode].filter(Boolean).join(" · "),
        url: `/office/enquiries/${id}`, tag: `enquiry-${id}`,
      }));
    }

    if (type === "job_assigned") {
      const { data: j } = await db.from("jobs").select("id, job_number, title, assigned_to, scheduled_start, customers(name), sites(name, postcode)").eq("id", id).maybeSingle();
      if (!j || !j.assigned_to || j.assigned_to !== b.user || !(await claim(`job_assigned:${id}:${j.assigned_to}:${today()}`))) return Response.json({ skipped: true });
      if (!(await wants(j.assigned_to, "jobs"))) return Response.json({ skipped: true });
      const { data: who } = await db.from("profiles").select("role").eq("id", j.assigned_to).maybeSingle();
      // deno-lint-ignore no-explicit-any
      const x = j as any;
      return Response.json(await deliver([j.assigned_to], {
        title: `New job: ${j.job_number} ${j.title ?? ""}`.trim(),
        body: [x.customers?.name, x.sites?.name ?? x.sites?.postcode, when(j.scheduled_start)].filter(Boolean).join(" · ") || "Tap to see the details",
        url: who?.role === "office" ? `/office/jobs/${id}` : `/engineer/jobs/${id}`, tag: `job-${id}`,
      }));
    }

    if (type === "job_rescheduled" || type === "visit_booked") {
      const { data: j } = await db.from("jobs").select("id, job_number, title, assigned_to, scheduled_start, status, customers(name), sites(name, postcode)").eq("id", id).maybeSingle();
      if (!j || ["completed", "invoiced", "cancelled"].includes(j.status)) return Response.json({ skipped: true });
      // A particular visit (return visits), or the job's own booking (older events)
      let who = j.assigned_to as string | null, start = j.scheduled_start as string | null, ret = false;
      if (b.visit) {
        const { data: v } = await db.from("job_visits").select("id, engineer_id, scheduled_start, created_at").eq("id", String(b.visit)).eq("job_id", id).maybeSingle();
        if (!v) return Response.json({ skipped: true });
        who = v.engineer_id; start = v.scheduled_start;
        const { count } = await db.from("job_visits").select("id", { count: "exact", head: true }).eq("job_id", id).lt("created_at", v.created_at);
        ret = (count ?? 0) > 0;
      }
      if (!who || who !== b.user || !start || new Date(start).getTime() !== new Date(b.start).getTime()) return Response.json({ skipped: true });
      if (!(await claim(`${type}:${id}:${who}:${start}`)) || !(await wants(who, "jobs"))) return Response.json({ skipped: true });
      const { data: prof } = await db.from("profiles").select("role").eq("id", who).maybeSingle();
      // deno-lint-ignore no-explicit-any
      const x = j as any;
      const label = type === "visit_booked" ? (ret ? "Return visit booked" : "Visit booked") : "Visit moved";
      return Response.json(await deliver([who], {
        title: `${label}: ${j.job_number} ${j.title ?? ""}`.trim(),
        body: [type === "visit_booked" ? when(start) : `Now ${when(start)}`, x.customers?.name, x.sites?.name ?? x.sites?.postcode].filter(Boolean).join(" · "),
        url: prof?.role === "office" ? `/office/jobs/${id}` : `/engineer/jobs/${id}`, tag: `job-${id}`,
      }));
    }

    if (type === "job_booked" || type === "job_completed") {
      const { data: j } = await db.from("jobs").select("id, job_number, title, status, customer_id, site_id, scheduled_start, sites(name)").eq("id", id).maybeSingle();
      if (!j) return Response.json({ skipped: true });
      const booked = type === "job_booked";
      let start = j.scheduled_start as string | null;
      if (booked && b.visit) {
        const { data: v } = await db.from("job_visits").select("scheduled_start").eq("id", String(b.visit)).eq("job_id", id).maybeSingle();
        start = v?.scheduled_start ?? null;
      }
      if (booked && (!start || new Date(start).getTime() !== new Date(b.start).getTime() || ["completed", "invoiced", "cancelled"].includes(j.status))) return Response.json({ skipped: true });
      if (!booked && j.status !== "completed") return Response.json({ skipped: true });
      if (!(await claim(booked ? `job_booked:${id}:${start}` : `job_completed:${id}`))) return Response.json({ skipped: true });
      const pref = booked ? "job_booked" : "job_completed";
      const { data: people } = await db.from("profiles").select("id, notify_prefs").eq("role", "customer").eq("customer_id", j.customer_id).eq("active", true);
      // accounts limited to some sites only hear about those sites
      const ids = (people ?? []).map((p) => p.id as string);
      const { data: limits } = ids.length ? await db.from("profile_sites").select("profile_id, site_id").in("profile_id", ids) : { data: [] };
      const limited = new Map<string, Set<string>>();
      for (const l of limits ?? []) { if (!limited.has(l.profile_id)) limited.set(l.profile_id, new Set()); limited.get(l.profile_id)!.add(l.site_id); }
      const to = (people ?? []).filter((p) => (p.notify_prefs ?? {})[pref] !== false)
        .filter((p) => !limited.has(p.id) || (!!j.site_id && limited.get(p.id)!.has(j.site_id)))
        .map((p) => p.id as string);
      // deno-lint-ignore no-explicit-any
      const site = (j as any).sites?.name;
      return Response.json(await deliver(to, booked ? {
        title: b.moved ? `Visit moved – ${j.job_number}` : `Visit booked – ${j.job_number}`,
        body: [`${b.moved ? "Now" : "We'll be with you"} ${when(start)}`, j.title, site].filter(Boolean).join(" · "),
        url: `/customer/jobs/${id}`, tag: `job-${id}`,
      } : {
        title: `Job completed – ${j.job_number}`,
        body: [j.title, site].filter(Boolean).join(" · ") || "Tap to see the details",
        url: `/customer/jobs/${id}`, tag: `job-${id}`,
      }));
    }

    if (type === "invoice_paid") {
      const { data: inv } = await db.from("invoices").select("id, invoice_number, kind, status, total, customers(name)").eq("id", id).maybeSingle();
      if (!inv || inv.status !== "paid" || !(await claim(`invoice_paid:${id}`))) return Response.json({ skipped: true });
      const to = (await officeUsers("payments")).filter((u) => u !== b.actor);
      // deno-lint-ignore no-explicit-any
      const name = (inv as any).customers?.name ?? "";
      const pf = inv.kind === "proforma";
      return Response.json(await deliver(to, {
        title: pf ? `Deposit received – ${inv.invoice_number}` : `${inv.invoice_number} paid ✅`,
        body: [name, money(inv.total)].filter(Boolean).join(" · "),
        url: `/office/invoices/${id}`, tag: `invoice-${id}`,
      }));
    }

    if (type === "event_assigned") {
      const { data: e } = await db.from("calendar_events").select("id, title, starts_at, ends_at, all_day, assigned_to").eq("id", id).maybeSingle();
      if (!e || !e.assigned_to || e.assigned_to !== b.user || new Date(e.starts_at).getTime() !== new Date(b.start).getTime()) return Response.json({ skipped: true });
      if (!(await claim(`event:${id}:${e.assigned_to}:${e.starts_at}`)) || !(await wants(e.assigned_to, "jobs"))) return Response.json({ skipped: true });
      const { data: who } = await db.from("profiles").select("role").eq("id", e.assigned_to).maybeSingle();
      const day = new Date(e.starts_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Europe/London" });
      return Response.json(await deliver([e.assigned_to], {
        title: `On your schedule: ${e.title}`,
        body: e.all_day ? `${day} · all day` : when(e.starts_at),
        url: who?.role === "office" ? `/office/schedule/events/${id}` : `/engineer/schedule/events/${id}`, tag: `event-${id}`,
      }));
    }

    if (type === "job_logged") {
      const { data: j } = await db.from("jobs").select("id, job_number, title, created_at, created_by, customers(name), sites(name)").eq("id", id).maybeSingle();
      if (!j || !recent(j.created_at) || !(await claim(`job_logged:${id}`))) return Response.json({ skipped: true });
      const { data: who } = await db.from("profiles").select("role").eq("id", j.created_by ?? "").maybeSingle();
      if (who?.role !== "customer") return Response.json({ skipped: true });
      // deno-lint-ignore no-explicit-any
      const x = j as any;
      return Response.json(await deliver(await officeUsers("customer_jobs"), {
        title: `Job logged – ${x.customers?.name ?? "customer"}`,
        body: [j.job_number, j.title, x.sites?.name].filter(Boolean).join(" · "),
        url: `/office/jobs/${id}`, tag: `job-${id}`,
      }));
    }

    if (type === "estimate_response") {
      const { data: q } = await db.from("quotes").select("id, quote_number, status, total, responded_via, responded_by_name, updated_at, customers(name)").eq("id", id).maybeSingle();
      if (!q || q.responded_via !== "online" || !["accepted", "declined"].includes(q.status) || !(await claim(`estimate:${id}:${q.status}`))) return Response.json({ skipped: true });
      // deno-lint-ignore no-explicit-any
      const x = q as any;
      const accepted = q.status === "accepted";
      return Response.json(await deliver(await officeUsers("estimates"), {
        title: `${q.quote_number} ${accepted ? "accepted ✅" : "declined"} – ${x.customers?.name ?? ""}`,
        body: accepted ? `${money(q.total)}${q.responded_by_name ? ` · by ${q.responded_by_name}` : ""} · create the job when ready` : (q.responded_by_name ? `By ${q.responded_by_name}` : "Tap to see their reason"),
        url: `/office/estimates/${id}`, tag: `estimate-${id}`,
      }));
    }

    return Response.json({ skipped: true });
  } catch (err) {
    console.error(err);
    return Response.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
});
