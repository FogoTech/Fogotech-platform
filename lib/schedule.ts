// Schedule (calendar) data: scheduled jobs + calendar entries, in UK time.
import type { createClient } from "@/lib/supabase/server";
import { londonLocalToIso } from "@/lib/time";

type DB = Awaited<ReturnType<typeof createClient>>;

const dateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const londonDate = (iso: string) => dateFmt.format(new Date(iso));
export const londonTime = (iso: string) => timeFmt.format(new Date(iso));
export const todayISO = () => dateFmt.format(new Date());

export function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
export const startOfWeek = (date: string) => addDays(date, -((weekdayOf(date) + 6) % 7)); // Monday
export const firstOfMonth = (date: string) => `${date.slice(0, 7)}-01`;
export function addMonths(date: string, n: number) {
  const d = new Date(`${firstOfMonth(date)}T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}
export const days = (from: string, count: number) => Array.from({ length: count }, (_, i) => addDays(from, i));
export const dayLabel = (date: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });

export const PALETTE = ["#18803a", "#2563eb", "#c2410c", "#7c3aed", "#0d9488", "#be185d", "#a16207", "#475569"];
export const UNASSIGNED = "#9ca3af";
export const EVERYONE = "#c9a227";

export type Person = { id: string; name: string; colour: string; role: string };
export type Item = {
  id: string; kind: "job" | "event"; title: string; sub: string; start: string; end: string | null; allDay: boolean;
  who: string | null; whoName: string; colour: string; href: string; done: boolean; dates: string[];
};

/** Staff who can be put on the schedule, each with a colour. */
export async function schedulePeople(supabase: DB): Promise<Person[]> {
  const { data } = await supabase.from("profiles").select("id, full_name, email, role, is_engineer").in("role", ["engineer", "office"]).eq("active", true).order("full_name");
  const doesJobs = (p: { role: string; is_engineer: boolean | null }) => p.role === "engineer" || !!p.is_engineer;
  const rows = (data ?? []).sort((a, b) => Number(doesJobs(b)) - Number(doesJobs(a)));
  return rows.map((p, i) => ({ id: p.id, name: p.full_name || p.email || "Unnamed", role: p.role, colour: PALETTE[i % PALETTE.length] }));
}

/** Jobs and entries between two dates (inclusive), optionally for one person. */
export async function loadSchedule(supabase: DB, o: { from: string; to: string; role: "office" | "engineer"; userId: string; who?: string | null; people: Person[] }) {
  const fromIso = londonLocalToIso(`${o.from}T00:00`)!;
  const toIso = londonLocalToIso(`${addDays(o.to, 1)}T00:00`)!;
  const base = o.role === "office" ? "/office" : "/engineer";
  const person = (id: string | null) => o.people.find((p) => p.id === id);

  let jq = supabase.from("job_visits")
    .select("id, engineer_id, scheduled_start, scheduled_end, left_at, jobs!inner(id, job_number, title, status, customers(name), sites(name, postcode))")
    .not("scheduled_start", "is", null).neq("jobs.status", "cancelled")
    .lt("scheduled_start", toIso).or(`scheduled_end.gte.${fromIso},and(scheduled_end.is.null,scheduled_start.gte.${fromIso})`);
  if (o.role === "engineer") jq = jq.eq("engineer_id", o.userId);
  else if (o.who === "none") jq = jq.is("engineer_id", null);
  else if (o.who) jq = jq.eq("engineer_id", o.who);

  let eq = supabase.from("calendar_events").select("id, title, notes, starts_at, ends_at, all_day, assigned_to, everyone, customers(name), sites(name, postcode)")
    .lt("starts_at", toIso).or(`ends_at.gte.${fromIso},and(ends_at.is.null,starts_at.gte.${fromIso})`);
  if (o.role === "office" && o.who === "none") eq = eq.is("assigned_to", null);
  else if (o.role === "office" && o.who) eq = eq.or(`assigned_to.eq.${o.who},everyone.eq.true`);

  const [{ data: jobs }, { data: events }] = await Promise.all([jq, eq]);
  const span = (start: string, end: string | null) => {
    const a = londonDate(start);
    const b = end ? londonDate(new Date(new Date(end).getTime() - 60_000).toISOString()) : a;
    const out: string[] = [];
    for (let d = a; d <= b && out.length < 62; d = addDays(d, 1)) out.push(d);
    return out.length ? out : [a];
  };

  const items: Item[] = [];
  for (const v of jobs ?? []) {
    // deno-lint-ignore no-explicit-any
    const j = v.jobs as any;
    const p = person(v.engineer_id);
    items.push({
      id: v.id, kind: "job", title: `${j.job_number} ${j.title ?? ""}`.trim(),
      sub: [j.customers?.name, j.sites?.name ?? j.sites?.postcode].filter(Boolean).join(" · "),
      start: v.scheduled_start!, end: v.scheduled_end, allDay: false,
      who: v.engineer_id, whoName: p?.name ?? (v.engineer_id ? "" : "Not assigned"), colour: p?.colour ?? UNASSIGNED,
      href: `${base}/jobs/${j.id}`, done: !!v.left_at || ["completed", "invoiced"].includes(j.status), dates: span(v.scheduled_start!, v.scheduled_end),
    });
  }
  for (const e of events ?? []) {
    // deno-lint-ignore no-explicit-any
    const x = e as any;
    const p = person(e.assigned_to);
    items.push({
      id: e.id, kind: "event", title: e.title, sub: [x.customers?.name, x.sites?.name ?? x.sites?.postcode].filter(Boolean).join(" · "),
      start: e.starts_at, end: e.ends_at, allDay: e.all_day,
      who: e.assigned_to, whoName: e.everyone ? "Everyone" : p?.name ?? "Office", colour: e.everyone ? EVERYONE : p?.colour ?? UNASSIGNED,
      href: `${base}/schedule/events/${e.id}`, done: false, dates: span(e.starts_at, e.ends_at),
    });
  }
  items.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
  return items;
}

export function timeRange(i: Item, date: string) {
  if (i.allDay) return "All day";
  const sd = londonDate(i.start);
  const ed = i.end ? londonDate(i.end) : sd;
  const s = sd === date ? londonTime(i.start) : null;
  const e = i.end && ed === date ? londonTime(i.end) : null;
  if (s && e) return `${s}–${e}`;
  if (s) return i.end && ed !== date ? `From ${s}` : s;
  if (e) return `Until ${e}`;
  return "All day";
}
