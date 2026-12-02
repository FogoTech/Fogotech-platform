import Link from "next/link";
import { londonDate, londonTime, timeRange, UNASSIGNED, type Item } from "@/lib/schedule";

const HOUR = 64; // px per hour

const mins = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

/** One day as an hour-by-hour timeline. Things at the same time sit side by side. */
export function DayTimeline({ date, items, showWho, isToday, addHref }: { date: string; items: Item[]; showWho: boolean; isToday: boolean; addHref?: string }) {
  const allDay = items.filter((i) => i.allDay);
  const timed = items.filter((i) => !i.allDay).map((i) => {
    const s = londonDate(i.start) === date ? mins(londonTime(i.start)) : 0;
    const e = i.end ? (londonDate(i.end) === date ? mins(londonTime(i.end)) : 24 * 60) : s + 60;
    return { i, s, e: Math.max(e, s + 30) };
  }).sort((a, b) => a.s - b.s || b.e - a.e);

  // Side by side when they overlap
  type Placed = (typeof timed)[number] & { col: number; cols: number };
  const placed: Placed[] = [];
  let cluster: Placed[] = [], clusterEnd = -1;
  const close = () => { const n = Math.max(1, ...cluster.map((c) => c.col + 1)); cluster.forEach((c) => (c.cols = n)); cluster = []; };
  for (const t of timed) {
    if (t.s >= clusterEnd) { close(); clusterEnd = -1; }
    const used = new Set(cluster.filter((c) => c.e > t.s).map((c) => c.col));
    let col = 0; while (used.has(col)) col++;
    const p = { ...t, col, cols: 1 };
    cluster.push(p); placed.push(p); clusterEnd = Math.max(clusterEnd, t.e);
  }
  close();

  const now = new Date().toISOString();
  const nowMin = mins(londonTime(now));
  const first = Math.min(7, ...timed.map((t) => Math.floor(t.s / 60)), isToday ? Math.floor(nowMin / 60) : 24);
  const last = Math.max(19, ...timed.map((t) => Math.ceil(t.e / 60)), isToday ? Math.ceil(nowMin / 60) : 0);
  const hours = Array.from({ length: last - first }, (_, k) => first + k);
  const y = (m: number) => ((m - first * 60) / 60) * HOUR;

  return (
    <div className="rounded-xl border border-brand-line bg-white">
      {allDay.length > 0 && (
        <div className="space-y-1.5 border-b border-brand-line p-2">
          {allDay.map((i) => (
            <Link key={i.id} href={i.href} className="block rounded-lg border border-brand-line px-2.5 py-1.5 text-sm hover:border-brand-green" style={{ borderLeft: `4px solid ${i.colour}` }}>
              <span className="text-xs font-semibold text-brand-mute">All day · </span><span className="font-medium">{i.title}</span>
              {showWho && <span className="text-xs" style={{ color: i.colour === UNASSIGNED ? undefined : i.colour }}> · {i.whoName}</span>}
            </Link>
          ))}
        </div>
      )}
      <div className="relative" style={{ height: hours.length * HOUR }}>
        {hours.map((h, k) => (
          <div key={h} className="absolute inset-x-0 border-t border-brand-line" style={{ top: k * HOUR }}>
            {addHref
              ? <Link href={`${addHref}&time=${String(h).padStart(2, "0")}:00`} className="block w-12 pl-2 pt-0.5 text-[11px] text-brand-mute hover:text-brand-green">{String(h).padStart(2, "0")}:00</Link>
              : <span className="block w-12 pl-2 pt-0.5 text-[11px] text-brand-mute">{String(h).padStart(2, "0")}:00</span>}
          </div>
        ))}
        {isToday && nowMin >= first * 60 && nowMin <= last * 60 && (
          <div className="pointer-events-none absolute left-12 right-0 z-20 border-t-2 border-red-500" style={{ top: y(nowMin) }}>
            <span className="absolute -left-1.5 -top-[5px] h-2 w-2 rounded-full bg-red-500" />
          </div>
        )}
        <div className="absolute bottom-0 left-12 right-1.5 top-0">
          {placed.map(({ i, s, e, col, cols }) => {
            const h = Math.max(y(e) - y(s), 30);
            return (
              <Link key={`${i.kind}-${i.id}`} href={i.href}
                className={`absolute z-10 overflow-hidden rounded-lg border border-brand-line bg-white px-2 py-1 text-xs shadow-sm hover:z-30 hover:border-brand-green ${i.done ? "opacity-60" : ""}`}
                style={{ top: y(s) + 1, height: h - 2, left: `calc(${(100 / cols) * col}% + 2px)`, width: `calc(${100 / cols}% - 4px)`, borderLeft: `4px solid ${i.colour}`, background: `color-mix(in srgb, ${i.colour} 8%, white)` }}>
                <div className="font-semibold text-brand-mute">{timeRange(i, date)}{i.kind === "event" ? " · Entry" : ""}{i.done ? " · ✓" : ""}</div>
                <div className={`text-sm font-medium leading-snug ${i.done ? "line-through" : ""}`}>{i.title}</div>
                {h > 70 && i.sub && <div className="truncate text-brand-mute">{i.sub}</div>}
                {h > 90 && showWho && <div className="truncate" style={{ color: i.colour === UNASSIGNED ? undefined : i.colour }}>{i.whoName}</div>}
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
