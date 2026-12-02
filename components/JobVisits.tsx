import { SubmitButton } from "@/components/SubmitButton";
import { Notice } from "@/components/ui";
import { addTimeByHand, arriveOnSite, bookVisit, deleteVisit, leaveSite, saveMyTime, updateVisit } from "@/app/actions/visits";
import { duration, minutesOnSite, type Visit } from "@/lib/visits";
import { isoToLondonLocal } from "@/lib/time";

type Person = { id: string; full_name: string | null; email: string | null; is_subcontractor?: boolean | null };

const tz = { timeZone: "Europe/London" } as const;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { ...tz, weekday: "short", day: "numeric", month: "short" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { ...tz, hour: "2-digit", minute: "2-digit" });
const sameDay = (a: string, b: string) => day(a) === day(b);

function Slot({ v }: { v: Visit }) {
  if (!v.scheduled_start) return <span className="text-brand-mute">Not booked in advance</span>;
  const end = v.scheduled_end;
  return <span>{day(v.scheduled_start)}, {time(v.scheduled_start)}{end ? `–${sameDay(v.scheduled_start, end) ? time(end) : `${day(end)} ${time(end)}`}` : ""}</span>;
}

function OnSite({ v }: { v: Visit }) {
  if (!v.arrived_at) return <span className="text-brand-mute">No time recorded</span>;
  const d = v.scheduled_start && sameDay(v.scheduled_start, v.arrived_at) ? "" : `${day(v.arrived_at)}, `;
  if (!v.left_at) return <span className="font-semibold text-brand-green">On site since {d}{time(v.arrived_at)} · {duration(minutesOnSite(v))} so far</span>;
  const l = sameDay(v.arrived_at, v.left_at) ? time(v.left_at) : `${day(v.left_at)} ${time(v.left_at)}`;
  return <span>On site {d}{time(v.arrived_at)}–{l} · <strong>{duration(minutesOnSite(v))}</strong></span>;
}

const Field = ({ label, name, value, type = "datetime-local" }: { label: string; name: string; value?: string; type?: string }) => (
  <div><label className="label">{label}</label><input className="input" type={type} name={name} defaultValue={value ?? ""} /></div>
);

/**
 * Visits to a job and time on site.
 * mode "office": book / edit / delete any visit. mode "engineer": clock in/out and fix their own times.
 * canClock shows the Arrived / Leaving buttons for the signed-in person.
 */
export function JobVisits({ jobId, visits, mode, me, canClock, open, engineers = [], defaultEngineer, sp }: {
  jobId: string; visits: Visit[]; mode: "office" | "engineer"; me: string; canClock: boolean; open: boolean;
  engineers?: Person[]; defaultEngineer?: string | null; sp: Record<string, string | undefined>;
}) {
  const mine = visits.find((v) => v.engineer_id === me && v.arrived_at && !v.left_at);
  const total = visits.reduce((a, v) => a + minutesOnSite(v), 0);
  const timed = visits.filter((v) => v.arrived_at).length;
  const office = mode === "office";
  const msg: Record<string, string> = {
    booked: "Visit booked.", saved: "Visit saved.", deleted: "Visit deleted.", added: "Time added.",
    arrived: "Arrival time recorded. Tap “Leaving site” when you go.", left: "Leaving time recorded.",
  };
  const engineerOptions = (
    <>
      <option value="">Not assigned</option>
      {engineers.map((e) => <option key={e.id} value={e.id}>{e.full_name || e.email}{e.is_subcontractor ? " (sub-contractor)" : ""}</option>)}
    </>
  );

  return (
    <section id="visits" className="scroll-mt-20">
      <div className="mb-3 mt-8 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Visits &amp; time on site</h2>
        {timed > 0 && <span className="text-sm text-brand-mute">Total <strong className="text-brand-green-dark">{duration(total)}</strong> over {timed} visit{timed === 1 ? "" : "s"}</span>}
      </div>
      {sp.visit && msg[sp.visit] && <Notice tone="success">{msg[sp.visit]}</Notice>}

      {canClock && open && (
        <div className={`card mb-3 flex flex-wrap items-center justify-between gap-3 ${mine ? "border-brand-green bg-brand-bg" : ""}`}>
          {mine ? (
            <>
              <div className="text-sm"><div className="font-semibold text-brand-green">🟢 You&apos;re on site</div><div>Since {time(mine.arrived_at!)} · {duration(minutesOnSite(mine))} so far</div></div>
              <form action={leaveSite}><input type="hidden" name="job_id" value={jobId} /><SubmitButton className="btn-gold" pendingText="Saving…">Leaving site</SubmitButton></form>
            </>
          ) : (
            <>
              <div className="text-sm text-brand-mute">Tap when you get there – it records the time.</div>
              <form action={arriveOnSite}><input type="hidden" name="job_id" value={jobId} /><SubmitButton className="btn-primary" pendingText="Saving…">Arrived on site</SubmitButton></form>
            </>
          )}
        </div>
      )}

      <div className="space-y-2">
        {visits.map((v, i) => {
          const canEditTime = !office && v.engineer_id === me;
          return (
            <div key={v.id} className={`card text-sm ${v.arrived_at && !v.left_at ? "border-brand-green" : ""}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <div className="font-semibold">Visit {i + 1}{i > 0 ? " · return visit" : ""}</div>
                <div className="text-brand-mute">{v.engineer_name ?? "No engineer"}</div>
              </div>
              <div>📅 <Slot v={v} /></div>
              <div>⏱ <OnSite v={v} /></div>
              {v.notes && <div className="mt-1 whitespace-pre-wrap text-brand-mute">{v.notes}</div>}

              {office && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-brand-green">Edit</summary>
                  <form action={updateVisit} className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="id" value={v.id} /><input type="hidden" name="job_id" value={jobId} />
                    <div className="sm:col-span-2"><label className="label">Engineer</label>
                      <select className="input" name="engineer_id" defaultValue={v.engineer_id ?? ""}>{engineerOptions}</select></div>
                    <Field label="Booked from" name="start" value={isoToLondonLocal(v.scheduled_start)} />
                    <Field label="Booked until" name="end" value={isoToLondonLocal(v.scheduled_end)} />
                    <Field label="Arrived" name="arrived" value={isoToLondonLocal(v.arrived_at)} />
                    <Field label="Left" name="left" value={isoToLondonLocal(v.left_at)} />
                    <div className="sm:col-span-2"><label className="label">Notes</label><textarea className="input min-h-16" name="notes" defaultValue={v.notes ?? ""} /></div>
                    <div className="sm:col-span-2"><SubmitButton className="btn-primary">Save visit</SubmitButton></div>
                  </form>
                  <form action={deleteVisit} className="mt-3">
                    <input type="hidden" name="id" value={v.id} /><input type="hidden" name="job_id" value={jobId} />
                    <label className="mr-2 text-xs"><input type="checkbox" required className="mr-1" />Yes, delete this visit</label>
                    <SubmitButton className="text-xs text-red-700 underline" pendingText="Deleting…">Delete</SubmitButton>
                  </form>
                </details>
              )}
              {canEditTime && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-brand-green">{v.arrived_at ? "Correct the times" : "Add the times"}</summary>
                  <form action={saveMyTime} className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="id" value={v.id} /><input type="hidden" name="job_id" value={jobId} />
                    <Field label="Arrived" name="arrived" value={isoToLondonLocal(v.arrived_at)} />
                    <Field label="Left" name="left" value={isoToLondonLocal(v.left_at)} />
                    <div className="sm:col-span-2"><label className="label">Notes</label><textarea className="input min-h-16" name="notes" defaultValue={v.notes ?? ""} /></div>
                    <div className="sm:col-span-2"><SubmitButton className="btn-primary">Save</SubmitButton></div>
                  </form>
                </details>
              )}
            </div>
          );
        })}
        {!visits.length && <div className="card text-sm text-brand-mute">No visits yet.{office ? " Book one below." : ""}</div>}
      </div>

      <div className="mt-3 space-y-2">
        {office && (
          <details className="card" open={!!sp.overlap || !visits.length}>
            <summary className="cursor-pointer font-semibold text-brand-green">{visits.length ? "+ Book a return visit" : "+ Book a visit"}</summary>
            <form action={bookVisit} className="mt-3 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="job_id" value={jobId} />
              {sp.overlap && (
                <div className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900 sm:col-span-2">
                  <strong>Overlaps {sp.overlap}.</strong> Book it anyway?
                  <label className="mt-2 flex items-center gap-2"><input type="checkbox" name="confirm_overlap" required /> Yes, book it anyway</label>
                </div>
              )}
              <div className="sm:col-span-2"><label className="label">Engineer</label>
                <select className="input" name="engineer_id" defaultValue={sp.va ?? defaultEngineer ?? ""}>{engineerOptions}</select></div>
              <Field label="Start" name="start" value={sp.vs} />
              <Field label="End (default +2h)" name="end" value={sp.ve} />
              <div className="sm:col-span-2"><SubmitButton className="btn-primary" pendingText="Booking…">Book visit</SubmitButton></div>
            </form>
          </details>
        )}
        <details className="card">
          <summary className="cursor-pointer font-semibold text-brand-green">+ Add time by hand</summary>
          <p className="mt-2 text-xs text-brand-mute">For a visit you forgot to clock, or one that wasn&apos;t booked. To fill in a booked visit, use {office ? "Edit" : "“Add the times”"} on that visit instead.</p>
          <form action={addTimeByHand} className="mt-3 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="job_id" value={jobId} />
            {office && <div className="sm:col-span-2"><label className="label">Engineer</label>
              <select className="input" name="engineer_id" defaultValue={me}>{engineerOptions}</select></div>}
            <Field label="Arrived" name="arrived" />
            <Field label="Left" name="left" />
            <div className="sm:col-span-2"><label className="label">Notes</label><textarea className="input min-h-16" name="notes" placeholder="e.g. Fitted the new PSU" /></div>
            <div className="sm:col-span-2"><SubmitButton className="btn-primary">Add time</SubmitButton></div>
          </form>
        </details>
      </div>
    </section>
  );
}
