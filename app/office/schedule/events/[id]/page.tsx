import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { EventForm } from "@/components/EventForm";
import { SubmitButton } from "@/components/SubmitButton";
import { deleteEvent } from "@/app/actions/calendar";
import { addDays, londonDate, londonTime, schedulePeople } from "@/lib/schedule";

export default async function EditEvent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const { data: e } = await supabase.from("calendar_events").select("*").eq("id", id).maybeSingle();
  if (!e) notFound();
  const people = await schedulePeople(supabase);
  const date = londonDate(e.starts_at);
  const endDate = e.ends_at ? (e.all_day ? addDays(londonDate(e.ends_at), -1) : londonDate(e.ends_at)) : date;
  return (
    <>
      <Link href={`/office/schedule?date=${date}`} className="mb-2 inline-block text-sm text-brand-green hover:underline">← Schedule</Link>
      <h1 className="mb-4 text-2xl font-bold text-brand-green-dark">{e.title}</h1>
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      <div className="max-w-3xl">
        <EventForm people={people} v={{
          id, title: e.title, notes: e.notes, date, end_date: endDate, all_day: e.all_day,
          start_time: e.all_day ? "09:00" : londonTime(e.starts_at), end_time: e.ends_at && !e.all_day ? londonTime(e.ends_at) : "",
          who: e.everyone ? "everyone" : e.assigned_to ?? "office",
        }} />
        <form action={deleteEvent} className="mt-4">
          <input type="hidden" name="id" value={id} />
          <label className="mr-2 text-sm"><input type="checkbox" required className="mr-1" />Yes, delete it</label>
          <SubmitButton className="text-sm text-red-700 underline" pendingText="Deleting…">Delete</SubmitButton>
        </form>
      </div>
    </>
  );
}
