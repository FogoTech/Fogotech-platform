import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { SitePicker } from "@/components/SitePicker";
import { InvoiceLines, type Line } from "@/components/InvoiceLines";
import { saveEstimate, acceptEstimate, createJobFromEstimate, declineEstimate, reopenEstimate, deleteDraftEstimate, copyEstimate } from "@/app/actions/estimates";
import { ESTIMATE_STYLE, estimateStatus, todayLondon } from "@/lib/estimates";
import { formatDate, formatDateTime } from "@/lib/labels";
import { money } from "@/lib/money";
import { loadCatalog } from "@/lib/catalog";
import { Attachments } from "@/components/Attachments";
import { jobFiles, loadAttachments } from "@/lib/attachments";

export default async function EstimatePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string; sent?: string; locked?: string; accepted?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const { data: q } = await supabase.from("quotes").select("*, customers(id, name, email, accounts_email)").eq("id", id).maybeSingle();
  if (!q) notFound();
  const customer = q.customers as unknown as { id: string; name: string; email: string | null; accounts_email: string | null };

  const [{ data: lines }, { data: events }, { data: sites }, { data: jobs }, { data: invoices }, { data: openJobs }] = await Promise.all([
    supabase.from("quote_lines").select("kind, description, quantity, unit_price, invoice_id, image_path, show_image, labour_rate_id, optional, optional_label").eq("quote_id", id).order("sort_order"),
    supabase.from("quote_events").select("kind, detail, created_at").eq("quote_id", id).order("created_at", { ascending: false }),
    supabase.from("sites").select("id, name, postcode").eq("customer_id", customer.id).order("name"),
    supabase.from("jobs").select("id, job_number, title, status").eq("quote_id", id),
    supabase.from("invoices").select("id, invoice_number, total, status").eq("quote_id", id).order("created_at"),
    supabase.from("jobs").select("id, job_number, title").eq("customer_id", customer.id).not("status", "in", "(completed,invoiced,cancelled)").order("created_at", { ascending: false }),
  ]);
  const { priceList, suppliers, pricing, rates, kits, picUrl } = await loadCatalog(supabase, (lines ?? []).map((l) => l.image_path));
  const initial: Line[] = (lines ?? []).map((l) => {
    const k = (l.kind === "heading" || l.kind === "text" ? l.kind : "item") as Line["kind"];
    return { kind: k, description: l.description ?? "", quantity: k === "item" ? String(Number(l.quantity)) : "", unit_price: k === "item" ? String(Number(l.unit_price)) : "",
      image_path: l.image_path, image_url: picUrl(l.image_path), show_image: l.show_image, labour_rate_id: l.labour_rate_id, optional: l.optional, optional_label: l.optional_label };
  });
  const locked = (lines ?? []).some((l) => l.invoice_id);
  const { data: optionalLines0 } = await supabase.from("quote_lines").select("id, description, line_total").eq("quote_id", id).eq("optional", true).order("sort_order");
  const optionalLines = optionalLines0 ?? [];
  const view = estimateStatus(q);
  const st = ESTIMATE_STYLE[view];

  const [attachments, jobAtts] = await Promise.all([loadAttachments(supabase, { quoteId: id }), jobFiles(supabase, (jobs ?? [])[0]?.id)]);
  return (
    <>
      <Link href="/office/estimates" className="mb-2 inline-block text-sm text-brand-green hover:underline">← Estimates</Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-green-dark">Estimate {q.quote_number}</h1>
          <div className="text-sm text-brand-mute">
            <Link className="hover:underline" href={`/office/customers/${customer.id}`}>{customer.name}</Link> · Total {money(q.total)}
            {q.valid_until && view !== "accepted" && view !== "declined" ? ` · valid until ${formatDate(q.valid_until)}` : ""}
          </div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${st.cls}`}>{st.label}</span>
      </div>
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      {sp.saved && <Notice tone="success">Saved.{sp.locked ? " Lines weren't changed because part of this estimate is already invoiced." : ""}</Notice>}
      {sp.accepted && <Notice tone="success">Marked as accepted. Create the job below when you&apos;re ready.</Notice>}
      {sp.sent && <Notice tone="success">Estimate emailed to {q.sent_to}. A copy went to the office inbox.</Notice>}

      {((jobs ?? []).length > 0 || (invoices ?? []).length > 0) && (
        <div className="card mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {(jobs ?? []).map((j) => <Link key={j.id} className="text-brand-green underline" href={`/office/jobs/${j.id}`}>Job {j.job_number} {j.title}</Link>)}
          {(invoices ?? []).map((i) => <Link key={i.id} className="text-brand-green underline" href={`/office/invoices/${i.id}`}>{i.invoice_number} ({money(i.total)})</Link>)}
        </div>
      )}

      {/* Accept / decline */}
      {(view === "sent" || view === "expired" || view === "draft") && (
        <div className="card mb-4 grid gap-4 border-brand-green md:grid-cols-2">
          <form action={acceptEstimate} className="space-y-2">
            <input type="hidden" name="id" value={id} />
            <div className="font-semibold">Customer accepted?</div>
            {optionalLines.length > 0 && (
              <div className="space-y-1 rounded-lg bg-amber-50 p-2 text-sm">
                <div className="text-xs font-semibold text-amber-800">Tick the optional items they confirmed:</div>
                {optionalLines.map((o) => (
                  <label key={o.id} className="flex items-start gap-2">
                    <input type="checkbox" name="optional" value={o.id} className="mt-0.5 h-5 w-5 accent-amber-600" />
                    <span>{(o.description ?? "").split("\n")[0]} <span className="text-brand-mute">· {money(o.line_total)}</span></span>
                  </label>
                ))}
              </div>
            )}
            <input className="input" name="name" placeholder="Who accepted (optional)" />
            <SubmitButton className="btn-primary" pendingText="Saving…">Mark as accepted</SubmitButton>
            <p className="text-xs text-brand-mute">Customers can also accept online from the link in the estimate email.</p>
          </form>
          <form action={declineEstimate} className="space-y-2">
            <input type="hidden" name="id" value={id} />
            <div className="font-semibold">Customer declined?</div>
            <input className="input" name="reason" placeholder="Reason (optional), e.g. price, went elsewhere" />
            <SubmitButton className="btn-outline" pendingText="Saving…">Mark as declined</SubmitButton>
          </form>
        </div>
      )}
      {view === "accepted" && !(jobs ?? []).length && (
        <form action={createJobFromEstimate} className="card mb-4 space-y-2 border-brand-green">
          <input type="hidden" name="id" value={id} />
          <div className="font-semibold">Accepted{q.responded_by_name ? ` by ${q.responded_by_name}` : ""}{q.responded_via === "online" ? " online" : ""} – ready to create the job?</div>
          {q.response_note && <p className="rounded bg-brand-bg p-2 text-sm">&ldquo;{q.response_note}&rdquo;</p>}
          <select className="input" name="job" defaultValue="new">
            <option value="new">Create a new job from this estimate</option>
            {(openJobs ?? []).map((j) => <option key={j.id} value={j.id}>Link to {j.job_number} {j.title}</option>)}
          </select>
          <SubmitButton className="btn-gold" pendingText="Creating…">Create job</SubmitButton>
        </form>
      )}
      {view !== "declined" && view !== "draft" && (
        <Link href={`/office/invoices/proforma?quote=${id}`} className="btn-outline mb-4 mr-3 inline-block">+ Pro-forma / deposit request</Link>
      )}
      {(view === "accepted" || view === "declined") && (
        <form action={reopenEstimate} className="mb-4">
          <input type="hidden" name="id" value={id} />
          <SubmitButton className="text-sm text-brand-green underline" pendingText="…">Re-open this estimate</SubmitButton>
        </form>
      )}

      <form action={saveEstimate} className="space-y-4">
        <input type="hidden" name="id" value={id} />
        <div className="card grid gap-3 md:grid-cols-2">
          <div className="md:row-span-3">
            <label className="label">Estimate for</label>
            <textarea className="input min-h-32" name="bill_to" defaultValue={q.bill_to ?? customer.name} />
          </div>
          <div>
            <label className="label">Site</label>
            <SitePicker customerId={customer.id} sites={sites ?? []} defaultValue={q.site_id ?? ""} />
          </div>
          <div><label className="label">Reference</label><input className="input" name="reference" defaultValue={q.reference ?? ""} placeholder="e.g. Move kiosks & refit on poles" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">Date</label><input className="input" type="date" name="issue_date" defaultValue={q.issue_date ?? todayLondon()} /></div>
            <div><label className="label">Valid for (days)</label><input className="input" type="number" min={1} max={365} name="valid_days" defaultValue={q.valid_days ?? 30} /></div>
          </div>
        </div>

        <div className="card">
          <div className="mb-1 font-semibold">Sections &amp; lines</div>
          <p className="mb-3 text-xs text-brand-mute">Use &quot;+ Add section&quot; for each part of the job (e.g. First fix, CCTV). Each section gets its own subtotal, and can be invoiced separately later.</p>
          {locked ? (
            <div className="rounded-lg bg-brand-gold-light p-3 text-sm text-brand-gold-dark">
              Part of this estimate has been invoiced, so its lines are locked. Use &quot;Copy to a new estimate&quot; below to make changes.
            </div>
          ) : <InvoiceLines initial={initial} priceList={priceList} suppliers={suppliers} pricing={pricing} rates={rates} kits={kits} sectionsHint allowImages allowOptional />}
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" name="show_section_subtotals" defaultChecked={q.show_section_subtotals} className="h-5 w-5 accent-brand-green" />
            Show a subtotal under each section on the PDF
          </label>
        </div>

        <div className="card grid gap-3">
          <div><label className="label">Note on the estimate (optional)</label>
            <textarea className="input min-h-16" name="notes" defaultValue={q.notes ?? ""} placeholder="Printed under the total" /></div>
          <div><label className="label">Terms</label>
            <textarea className="input min-h-20" name="terms" defaultValue={q.terms ?? ""} />
            <p className="mt-1 text-xs text-brand-mute">&quot;Quote Valid For {q.valid_days ?? 30} Days&quot; is printed above the terms.</p></div>
        </div>

        <div className="flex flex-wrap gap-2">
          <SubmitButton name="intent" value="save">Save</SubmitButton>
          <SubmitButton name="intent" value="preview" className="btn-outline" pendingText="Building PDF…">Save &amp; preview PDF</SubmitButton>
        </div>

        <Attachments quoteId={id} items={attachments} jobFiles={jobAtts} docWord="estimate" />
        <div className="card space-y-3 border-brand-green">
          <div className="font-semibold">{q.sent_at ? "Send the estimate again" : "Email the estimate"}</div>
          <div><label className="label">To (separate several with commas)</label>
            <input className="input" name="send_to" defaultValue={q.sent_to ?? customer.email ?? customer.accounts_email ?? ""} placeholder="name@company.co.uk" /></div>
          <div><label className="label">Greeting</label><input className="input" name="greeting" defaultValue="Hi," /></div>
          <div><label className="label">Message (optional)</label><textarea className="input min-h-16" name="message" placeholder="Anything to add in the email" /></div>
          <SubmitButton name="intent" value="send" className="btn-gold" pendingText="Sending…">{q.sent_at ? "Save & send again" : "Save & send estimate"}</SubmitButton>
        </div>
      </form>

      {(events ?? []).length > 0 && (
        <div className="card mt-4 text-sm">
          <div className="mb-2 font-semibold">History</div>
          <ul className="space-y-1">{(events ?? []).map((e, i) => <li key={i}><span className="text-brand-mute">{formatDateTime(e.created_at)}</span> · {e.detail}</li>)}</ul>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-6">
        <form action={copyEstimate}><input type="hidden" name="id" value={id} />
          <SubmitButton className="text-sm text-brand-green underline" pendingText="Copying…">Copy to a new estimate</SubmitButton></form>
        {view === "draft" && !q.sent_at && (
          <form action={deleteDraftEstimate}><input type="hidden" name="id" value={id} />
            <SubmitButton className="text-sm text-red-700 underline" pendingText="Deleting…">Delete this draft</SubmitButton></form>
        )}
      </div>
    </>
  );
}
