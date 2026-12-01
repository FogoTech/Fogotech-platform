import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { EventForm } from "@/components/EventForm";
import { schedulePeople, todayISO, dayLabel } from "@/lib/schedule";

export default async function AddToSchedule({ searchParams }: { searchParams: Promise<{ date?: string; time?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : todayISO();
  const time = /^\d{2}:\d{2}$/.test(sp.time ?? "") ? sp.time! : "09:00";
  const people = await schedulePeople(supabase);
  return (
    <>
      <Link href={`/office/schedule?date=${date}`} className="mb-2 inline-block text-sm text-brand-green hover:underline">← Schedule</Link>
      <h1 className="mb-4 text-2xl font-bold text-brand-green-dark">Add to {dayLabel(date, { weekday: "long", day: "numeric", month: "long" })}</h1>
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      <div className="grid max-w-3xl gap-4">
        <Link href={`/office/jobs/new?start=${date}T${time}`} className="card flex items-center justify-between gap-3 border-brand-green hover:bg-brand-green-light">
          <div><div className="font-semibold">A job</div><div className="text-sm text-brand-mute">For a customer – pick the customer, engineer and time</div></div>
          <span className="text-2xl">›</span>
        </Link>
        <div>
          <div className="mb-2 font-semibold">Or a calendar entry</div>
          <EventForm v={{ date, start_time: time, end_time: `${String(Math.min(23, Number(time.slice(0, 2)) + 1)).padStart(2, "0")}${time.slice(2)}` }} people={people} />
        </div>
      </div>
    </>
  );
}
