import { SubmitButton } from "@/components/SubmitButton";
import { saveEvent } from "@/app/actions/calendar";
import type { Person } from "@/lib/schedule";

export type EventValues = { id?: string; title?: string; notes?: string | null; date: string; end_date?: string; all_day?: boolean; start_time?: string; end_time?: string; who?: string };

/** Calendar entry form (office). */
export function EventForm({ v, people }: { v: EventValues; people: Person[] }) {
  return (
    <form action={saveEvent} className="card space-y-3">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <div><label className="label">What</label><input className="input" name="title" required defaultValue={v.title ?? ""} placeholder="e.g. Supplier meeting, Site survey, Holiday" /></div>
      <div className="grid gap-3 md:grid-cols-2">
        <div><label className="label">Date</label><input className="input" type="date" name="date" required defaultValue={v.date} /></div>
        <div><label className="label">Until (for more than one day)</label><input className="input" type="date" name="end_date" defaultValue={v.end_date && v.end_date !== v.date ? v.end_date : ""} /></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="all_day" defaultChecked={v.all_day} className="h-5 w-5 accent-brand-green" /> All day</label>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">From</label><input className="input" type="time" name="start_time" defaultValue={v.start_time ?? "09:00"} /></div>
        <div><label className="label">To</label><input className="input" type="time" name="end_time" defaultValue={v.end_time ?? "10:00"} /></div>
      </div>
      <div>
        <label className="label">Who</label>
        <select className="input" name="who" defaultValue={v.who ?? "office"}>
          <option value="office">Office only</option>
          <option value="everyone">Everyone (office, engineers & subcontractors)</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.role === "office" ? " (office)" : ""}</option>)}
        </select>
        <p className="mt-1 text-xs text-brand-mute">An engineer you choose sees it on their schedule and gets a notification.</p>
      </div>
      <div><label className="label">Notes</label><textarea className="input min-h-20" name="notes" defaultValue={v.notes ?? ""} /></div>
      <SubmitButton className="btn-primary">{v.id ? "Save" : "Add to the schedule"}</SubmitButton>
    </form>
  );
}
