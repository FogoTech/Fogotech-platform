import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { Notice, PageHeader } from "@/components/ui";
import { JOB_TYPES } from "@/lib/labels";
import { SubmitButton } from "@/components/SubmitButton";
import { londonLocalToIso } from "@/lib/time";

async function createJob(formData: FormData) {
  "use server";
  const { supabase, profile } = await requireProfile(["office"]);
  const get = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const siteValue = get("site_id");
  const [customer_id, chosenSite] = siteValue?.includes(":") ? siteValue.split(":") : [get("customer_id"), null];
  let site_id = chosenSite || null;
  if (!site_id && customer_id) {
    // If the customer only has one site, use it
    const { data: only } = await supabase.from("sites").select("id").eq("customer_id", customer_id).limit(2);
    if (only?.length === 1) site_id = only[0].id;
  }
  // Optional: book the visit straight away
  const start = londonLocalToIso(get("scheduled_start"));
  let end = londonLocalToIso(get("scheduled_end"));
  if (start && (!end || end <= start)) end = new Date(new Date(start).getTime() + 2 * 3600_000).toISOString();
  const assigned_to = get("assigned_to");
  const { data, error } = await supabase.from("jobs").insert({
    customer_id, site_id: site_id || null,
    job_type: get("job_type"),
    title: get("title"),
    description: get("description"),
    customer_reference: get("customer_reference"),
    status: start && assigned_to ? "scheduled" : "awaiting_schedule",
    scheduled_start: start, scheduled_end: start ? end : null, assigned_to,
    created_by: profile.id,
  }).select("id").single();
  if (error) redirect(`/office/jobs/new?error=${encodeURIComponent(error.message)}`);
  redirect(`/office/jobs/${data!.id}`);
}

export default async function NewOfficeJob({ searchParams }: { searchParams: Promise<{ error?: string; customer?: string; site?: string; start?: string; who?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const { data: customers } = await supabase.from("customers").select("id, name, sites(id, name, postcode)").order("name");
  const { data: engineers } = await supabase.from("profiles").select("id, full_name, email, is_subcontractor").eq("role", "engineer").eq("active", true).order("full_name");
  const start = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(sp.start ?? "") ? sp.start! : "";
  const endDefault = start ? `${start.slice(0, 11)}${String(Math.min(23, Number(start.slice(11, 13)) + 2)).padStart(2, "0")}${start.slice(13)}` : "";
  const siteOwner = sp.site ? customers?.find((c) => (c.sites ?? []).some((s: { id: string }) => s.id === sp.site)) : undefined;
  const preselect = siteOwner ? `${siteOwner.id}:${sp.site}` : sp.customer && customers?.some((c) => c.id === sp.customer) ? `${sp.customer}:` : "";
  const back = siteOwner ? `/office/sites/${sp.site}` : sp.customer ? `/office/customers/${sp.customer}` : null;

  return (
    <>
      {back && <a href={back} className="mb-2 inline-block text-sm text-brand-green hover:underline">← Back</a>}
      <PageHeader title="New job" />
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      {!customers?.length ? (
        <Notice>Add a customer first under <a className="underline" href="/office/customers">Customers</a>.</Notice>
      ) : (
        <form action={createJob} className="card max-w-2xl space-y-4">
          <div>
            <label className="label">Customer &amp; site</label>
            <select className="input" name="site_id" required defaultValue={preselect}>
              <option value="" disabled>Choose…</option>
              {customers.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  <option value={`${c.id}:`}>{c.name} (no specific site)</option>
                  {(c.sites ?? []).map((s: { id: string; name: string; postcode: string | null }) => (
                    <option key={s.id} value={`${c.id}:${s.id}`}>{c.name} · {s.name}{s.postcode ? ` (${s.postcode})` : ""}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Type of job</label>
            <select className="input" name="job_type" required>
              {JOB_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div><label className="label">Short summary</label><input className="input" name="title" required maxLength={120} /></div>
          <div><label className="label">Details</label><textarea className="input min-h-32" name="description" /></div>
          <div><label className="label">Customer reference / PO</label><input className="input" name="customer_reference" /></div>
          <fieldset className="rounded-xl border border-brand-line p-3">
            <legend className="px-1 text-sm font-semibold">Book the visit now (optional)</legend>
            <div className="grid gap-3 md:grid-cols-3">
              <div><label className="label">Start</label><input className="input" type="datetime-local" name="scheduled_start" defaultValue={start} /></div>
              <div><label className="label">End</label><input className="input" type="datetime-local" name="scheduled_end" defaultValue={endDefault} /></div>
              <div>
                <label className="label">Engineer</label>
                <select className="input" name="assigned_to" defaultValue={sp.who ?? ""}>
                  <option value="">Not yet</option>
                  {(engineers ?? []).map((e) => <option key={e.id} value={e.id}>{e.full_name || e.email}{e.is_subcontractor ? " (sub)" : ""}</option>)}
                </select>
              </div>
            </div>
            <p className="mt-2 text-xs text-brand-mute">Leave blank to book it later from the job or the Schedule.</p>
          </fieldset>
          <SubmitButton className="btn-primary">Create job</SubmitButton>
        </form>
      )}
    </>
  );
}
