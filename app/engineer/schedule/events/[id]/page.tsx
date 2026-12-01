import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { londonDate, timeRange, dayLabel } from "@/lib/schedule";

export default async function ViewEvent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireProfile(["engineer"]);
  const { data: e } = await supabase.from("calendar_events").select("*").eq("id", id).maybeSingle();
  if (!e) notFound();
  const date = londonDate(e.starts_at);
  const when = timeRange({ allDay: e.all_day, start: e.starts_at, end: e.ends_at } as never, date);
  return (
    <>
      <Link href={`/engineer/schedule?date=${date}`} className="mb-2 inline-block text-sm text-brand-green hover:underline">← My schedule</Link>
      <div className="card max-w-xl space-y-2">
        <h1 className="text-xl font-bold">{e.title}</h1>
        <div className="text-sm">{dayLabel(date, { weekday: "long", day: "numeric", month: "long" })} · {when}</div>
        {e.notes && <p className="whitespace-pre-wrap text-sm">{e.notes}</p>}
      </div>
    </>
  );
}
