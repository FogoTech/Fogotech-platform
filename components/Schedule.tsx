import Link from "next/link";
import type { createClient } from "@/lib/supabase/server";
import { hebrewDate, isShabbat, jewishDay } from "@/lib/jewish";
import { DayTimeline } from "@/components/DayTimeline";
import {
  addDays, addMonths, dayLabel, days, firstOfMonth, loadSchedule, schedulePeople, startOfWeek, timeRange, todayISO, UNASSIGNED, type Item,
} from "@/lib/schedule";

type DB = Awaited<ReturnType<typeof createClient>>;
type SP = { view?: string; date?: string; who?: string };

export async function Schedule({ supabase, role, userId, sp }: { supabase: DB; role: "office" | "engineer"; userId: string; sp: SP }) {
  const view = sp.view === "month" ? "month" : sp.view === "day" ? "day" : "week";
  const today = todayISO();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;
  const who = role === "office" ? sp.who || null : null;
  const base = role === "office" ? "/office/schedule" : "/engineer/schedule";

  const from = view === "day" ? date : view === "week" ? startOfWeek(date) : startOfWeek(firstOfMonth(date));
  const count = view === "day" ? 1 : view === "week" ? 7 : 42;
  const list = days(from, count);
  const people = await schedulePeople(supabase);
  const items = await loadSchedule(supabase, { from, to: list[list.length - 1], role, userId, who, people });
  const byDay = new Map<string, Item[]>();
  for (const i of items) for (const d of i.dates) byDay.set(d, [...(byDay.get(d) ?? []), i]);

  const { data: waiting } = role === "office"
    ? await supabase.from("jobs").select("id, job_number, title, status, customers(name)").is("scheduled_start", null).in("status", ["new", "awaiting_schedule"]).order("created_at").limit(30)
    : { data: [] };

  const q = (o: { view?: string; date?: string; who?: string | null }) => {
    const p = new URLSearchParams();
    const v = o.view ?? view; if (v !== "week") p.set("view", v);
    const d = o.date ?? date; if (d !== today) p.set("date", d);
    const w = o.who === undefined ? who : o.who; if (w) p.set("who", w);
    const s = p.toString();
    return `${base}${s ? `?${s}` : ""}`;
  };
  const prev = view === "day" ? addDays(date, -1) : view === "week" ? addDays(date, -7) : addMonths(date, -1);
  const next = view === "day" ? addDays(date, 1) : view === "week" ? addDays(date, 7) : addMonths(date, 1);
  const title = view === "day" ? dayLabel(date, { weekday: "long", day: "numeric", month: "long" }) : view === "week"
    ? `${dayLabel(list[0], { day: "numeric", month: "short" })} – ${dayLabel(list[6], { day: "numeric", month: "short", year: "numeric" })}`
    : dayLabel(firstOfMonth(date), { month: "long", year: "numeric" });
  const thisMonth = date.slice(0, 7);

  const dayHead = (d: string, compact = false) => {
    const h = jewishDay(d);
    return (
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className={`font-semibold ${d === today ? "text-brand-green" : ""}`}>
          {dayLabel(d, compact ? { day: "numeric" } : { weekday: "short", day: "numeric", month: "short" })}
          {d === today && !compact && <span className="ml-1.5 rounded-full bg-brand-green px-1.5 py-0.5 text-[10px] text-white">Today</span>}
        </span>
        <span className={`text-[11px] text-brand-mute ${compact ? "hidden md:inline" : ""}`}>{hebrewDate(d)}</span>
        {h && <span className={`w-full truncate text-[11px] font-semibold ${h.yomTov ? "text-brand-gold-dark" : h.fast ? "text-stone-500" : "text-brand-green"} ${compact ? "hidden md:block" : ""}`}>{h.name}</span>}
        {!h && isShabbat(d) && !compact && <span className="w-full text-[11px] font-semibold text-brand-gold-dark">Shabbat</span>}
      </div>
    );
  };
  const quiet = (d: string) => isShabbat(d) || !!jewishDay(d)?.yomTov;

  const card = (i: Item, d: string) => (
    <Link key={`${i.kind}-${i.id}-${d}`} href={i.href}
      className={`block rounded-lg border border-brand-line bg-white px-2.5 py-2 text-sm shadow-sm hover:border-brand-green ${i.done ? "opacity-60" : ""}`}
      style={{ borderLeft: `4px solid ${i.colour}` }}>
      <div className="text-xs font-semibold text-brand-mute">{timeRange(i, d)}{i.kind === "event" ? " · Entry" : ""}{i.done ? " · ✓ done" : ""}</div>
      <div className={`font-medium leading-snug ${i.done ? "line-through" : ""}`}>{i.title}</div>
      {i.sub && <div className="truncate text-xs text-brand-mute">{i.sub}</div>}
      {role === "office" && <div className="mt-0.5 truncate text-xs" style={{ color: i.colour === UNASSIGNED ? undefined : i.colour }}>{i.whoName}</div>}
    </Link>
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-brand-green-dark">{role === "office" ? "Schedule" : "My schedule"}</h1>
        {role === "office" && <Link href={`/office/schedule/new?date=${date}`} className="btn-gold">+ Add</Link>}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Link href={q({ date: prev })} className="btn-secondary px-3 py-1.5" aria-label="Previous">‹</Link>
          <Link href={q({ date: today })} className="btn-secondary px-3 py-1.5 text-sm">Today</Link>
          <Link href={q({ date: next })} className="btn-secondary px-3 py-1.5" aria-label="Next">›</Link>
        </div>
        <div className="text-base font-semibold">{title}</div>
        <div className="ml-auto flex overflow-hidden rounded-lg border border-brand-line text-sm">
          {(["day", "week", "month"] as const).map((v) => (
            <Link key={v} href={q({ view: v })} className={`px-3 py-1.5 ${view === v ? "bg-brand-green text-white" : "bg-white"}`}>{v === "day" ? "Day" : v === "week" ? "Week" : "Month"}</Link>
          ))}
        </div>
      </div>

      {role === "office" && (
        <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
          <Link href={q({ who: null })} className={`whitespace-nowrap rounded-full border px-3 py-1 text-sm ${!who ? "border-brand-green bg-brand-green text-white" : "border-brand-line bg-white"}`}>Everyone</Link>
          {people.map((p) => (
            <Link key={p.id} href={q({ who: p.id })} className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-sm ${who === p.id ? "border-brand-green bg-brand-green-light font-semibold" : "border-brand-line bg-white"}`}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.colour }} />{p.name}
            </Link>
          ))}
          <Link href={q({ who: "none" })} className={`whitespace-nowrap rounded-full border px-3 py-1 text-sm ${who === "none" ? "border-brand-green bg-brand-green-light font-semibold" : "border-brand-line bg-white"}`}>Not assigned</Link>
        </div>
      )}

      {view === "day" ? (
        <div className={`rounded-xl border p-2 ${date === today ? "border-brand-green" : "border-brand-line"} ${quiet(date) ? "bg-brand-gold-light/50" : "bg-brand-bg"}`}>
          <div className="mb-2 px-1">{dayHead(date)}</div>
          <DayTimeline date={date} items={byDay.get(date) ?? []} showWho={role === "office"} isToday={date === today}
            addHref={role === "office" ? `/office/schedule/new?date=${date}` : undefined} />
          {!(byDay.get(date) ?? []).length && <div className="mt-2 px-1 text-sm text-brand-mute">Nothing booked{role === "office" ? " – tap a time to add something" : ""}.</div>}
        </div>
      ) : view === "week" ? (
        <div className="grid gap-2 md:grid-cols-7">
          {list.map((d) => {
            const its = byDay.get(d) ?? [];
            return (
              <div key={d} className={`rounded-xl border p-2 ${d === today ? "border-brand-green" : "border-brand-line"} ${quiet(d) ? "bg-brand-gold-light/50" : "bg-brand-bg md:bg-white"}`}>
                <Link href={q({ view: "day", date: d })} className="mb-2 block" title="Open this day">{dayHead(d)}</Link>
                <div className="space-y-1.5">
                  {its.map((i) => card(i, d))}
                  {!its.length && <div className="text-xs text-brand-mute">Nothing booked</div>}
                </div>
                {role === "office" && <Link href={`/office/schedule/new?date=${d}`} className="mt-1.5 inline-block text-xs text-brand-green">+ Add</Link>}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-brand-line bg-white">
          <div className="grid grid-cols-7 border-b border-brand-line bg-brand-bg text-center text-xs font-semibold text-brand-mute">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((n) => <div key={n} className="py-1.5">{n}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {list.map((d) => {
              const its = byDay.get(d) ?? [];
              const out = d.slice(0, 7) !== thisMonth;
              return (
                <div key={d} className={`min-h-16 border-b border-r border-brand-line p-1 md:min-h-28 md:p-1.5 ${out ? "opacity-40" : ""} ${quiet(d) ? "bg-brand-gold-light/50" : ""}`}>
                  <Link href={q({ view: "day", date: d })} className="block text-xs">{dayHead(d, true)}</Link>
                  {/* phone: dots */}
                  <Link href={q({ view: "day", date: d })} className="mt-1 flex flex-wrap gap-0.5 md:hidden">
                    {its.slice(0, 6).map((i) => <span key={`${i.id}-${d}`} className="h-2 w-2 rounded-full" style={{ background: i.colour }} />)}
                  </Link>
                  {/* larger screens: chips */}
                  <div className="mt-1 hidden space-y-0.5 md:block">
                    {its.slice(0, 3).map((i) => (
                      <Link key={`${i.id}-${d}`} href={i.href} className={`block truncate rounded px-1 py-0.5 text-[11px] text-white ${i.done ? "opacity-60" : ""}`} style={{ background: i.colour }}>
                        {i.allDay ? "" : `${timeRange(i, d).split("–")[0].replace("From ", "")} `}{i.title}
                      </Link>
                    ))}
                    {its.length > 3 && <Link href={q({ view: "day", date: d })} className="block text-[11px] text-brand-green">+{its.length - 3} more</Link>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {role === "office" && (waiting ?? []).length > 0 && (
        <div className="card mt-6">
          <div className="mb-2 font-semibold">Waiting to be booked ({(waiting ?? []).length})</div>
          <ul className="divide-y divide-brand-line text-sm">
            {(waiting ?? []).map((j) => (
              <li key={j.id}>
                <Link href={`/office/jobs/${j.id}#visits`} className="flex justify-between gap-2 py-2 hover:text-brand-green">
                  <span><span className="text-brand-mute">{j.job_number}</span> {j.title}</span>
                  <span className="truncate text-brand-mute">{(j.customers as unknown as { name: string } | null)?.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-4 text-xs text-brand-mute">Hebrew dates and Yamim Tovim are shown on each day; Shabbat and Yom Tov are shaded.</p>
    </>
  );
}
