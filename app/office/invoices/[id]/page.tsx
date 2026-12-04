import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { SitePicker } from "@/components/SitePicker";
import { InvoiceLines, type Line } from "@/components/InvoiceLines";
import { saveInvoice, sendReminder, recordPayment, markPaid, deletePayment, voidInvoice, deleteDraftInvoice, deductDeposits } from "@/app/actions/invoices";
import { availableDeposits } from "@/lib/deposits";
import { STATUS_STYLE, TERMS, invoiceStatus, todayLondon } from "@/lib/invoices";
import { formatDate, formatDateTime } from "@/lib/labels";
import { money } from "@/lib/money";
import { loadCatalog } from "@/lib/catalog";
import { Attachments } from "@/components/Attachments";
import { jobFiles, loadAttachments } from "@/lib/attachments";

export default async function InvoicePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string; sent?: string; reminded?: string; paid?: string; deducted?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const { data: inv } = await supabase.from("invoices")
    .select("*, customers(id, name, email, accounts_email), jobs(id, job_number, title)").eq("id", id).maybeSingle();
  if (!inv) notFound();
  const customer = inv.customers as unknown as { id: string; name: string; email: string | null; accounts_email: string | null };
  const billTo = customer.accounts_email || customer.email || "";
  const job = inv.jobs as unknown as { id: string; job_number: string; title: string } | null;

  const [{ data: lines }, { data: payments }, { data: events }, { data: templates }, { data: sites }] = await Promise.all([
    supabase.from("invoice_lines").select("kind, description, quantity, unit_price, labour_rate_id").eq("invoice_id", id).order("sort_order"),
    supabase.from("invoice_payments").select("id, paid_on, amount, method, note, is_deposit").eq("invoice_id", id).order("paid_on"),
    supabase.from("invoice_events").select("kind, detail, created_at").eq("invoice_id", id).order("created_at", { ascending: false }),
    supabase.from("payment_templates").select("id, name, is_default").eq("active", true).order("sort_order").order("name"),
    supabase.from("sites").select("id, name, postcode").eq("customer_id", customer.id).order("name"),
  ]);
  const initial: Line[] = (lines ?? []).map((l) => {
    const k = (l.kind === "heading" || l.kind === "text" ? l.kind : "item") as Line["kind"];
    return { kind: k, description: l.description ?? "", quantity: k === "item" ? String(Number(l.quantity)) : "", unit_price: k === "item" ? String(Number(l.unit_price)) : "", labour_rate_id: l.labour_rate_id };
  });
  const { priceList, suppliers, pricing, rates, kits } = await loadCatalog(supabase);
  const view = invoiceStatus(inv);
  const st = STATUS_STYLE[view];
  const due = Number(inv.total) - Number(inv.amount_paid);
  const isSent = !!inv.sent_at;
  const isPf = inv.kind === "proforma";
  const [attachments, jobAtts] = await Promise.all([loadAttachments(supabase, { invoiceId: id }), jobFiles(supabase, inv.job_id)]);
  const docName = isPf ? "pro-forma" : "invoice";
  // Pro-forma: where each payment was deducted. Invoice: deposits waiting on pro-formas.
  const { data: deductedOn } = isPf && (payments ?? []).length
    ? await supabase.from("invoice_payments").select("source_payment_id, invoices(id, invoice_number)").in("source_payment_id", (payments ?? []).map((p) => p.id))
    : { data: [] };
  const deductedMap = new Map((deductedOn ?? []).map((d) => [d.source_payment_id, d.invoices as unknown as { id: string; invoice_number: string }]));
  const waiting = !isPf && view !== "void" ? await availableDeposits(supabase, customer.id) : [];

  return (
    <>
      <Link href={job ? `/office/jobs/${job.id}` : "/office/invoices"} className="mb-2 inline-block text-sm text-brand-green hover:underline">
        ← {job ? `${job.job_number} ${job.title}` : "Invoices"}
      </Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-green-dark">{isPf ? "Pro-forma" : "Invoice"} {inv.invoice_number}</h1>
          <div className="text-sm text-brand-mute">
            <Link className="hover:underline" href={`/office/customers/${customer.id}`}>{customer.name}</Link>
            {" · "}Total {money(inv.total)}{Number(inv.amount_paid) > 0 ? ` · Due ${money(due)}` : ""}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${st.cls}`}>{st.label}</span>
          {view !== "void" && due > 0 && Number(inv.total) > 0 && (
            <form action={markPaid}>
              <input type="hidden" name="id" value={id} />
              <SubmitButton className="btn-primary px-3 py-1.5" pendingText="Saving…">✓ {isPf ? "Deposit received" : "Mark as paid"}{Number(inv.amount_paid) > 0 ? ` (${money(due)})` : ""}</SubmitButton>
            </form>
          )}
          {view !== "void" && due > 0 && Number(inv.total) > 0 && <a href="#payments" className="text-xs text-brand-green underline">part payment / other date</a>}
        </div>
      </div>
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      {sp.saved && <Notice tone="success">Saved.</Notice>}
      {sp.sent && <Notice tone="success">{isPf ? "Pro-forma" : "Invoice"} emailed to {inv.sent_to}. A copy went to the office inbox.</Notice>}
      {sp.deducted && <Notice tone="success">Deposit taken off this invoice.</Notice>}
      {isPf && <Notice>A pro-forma is a request for payment up front. Record the deposit here when it arrives – it&apos;s taken off the final invoice automatically.</Notice>}
      {sp.reminded && <Notice tone="success">Reminder sent.</Notice>}
      {sp.paid && <Notice tone="success">{due <= 0 ? `Marked as paid. If that was a mistake, remove the payment under "${isPf ? "Payments received" : "Payments & deposits"}".` : "Payment recorded."}</Notice>}
      {view === "void" && <Notice tone="error">This {docName} has been voided.</Notice>}

      <form action={saveInvoice} className="space-y-4">
        <input type="hidden" name="id" value={id} />
        <div className="card grid gap-3 md:grid-cols-2">
          <div className="md:row-span-3">
            <label className="label">Bill to</label>
            <textarea className="input min-h-32" name="bill_to" defaultValue={inv.bill_to ?? customer.name} />
          </div>
          <div>
            <label className="label">Site</label>
            <SitePicker customerId={customer.id} sites={sites ?? []} defaultValue={inv.site_id ?? ""} />
          </div>
          <div><label className="label">Reference</label><input className="input" name="reference" defaultValue={inv.reference ?? ""} placeholder="e.g. Door adjustment" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label">{isPf ? "Date" : "Invoice date"}</label><input className="input" type="date" name="issue_date" defaultValue={inv.issue_date ?? todayLondon()} /></div>
            <div>
              <label className="label">Terms</label>
              <select className="input" name="terms" defaultValue={inv.terms ?? "receipt"}>
                {TERMS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Due date <span className="font-normal text-brand-mute">(only used with &quot;Custom due date&quot;)</span></label>
            <input className="input" type="date" name="due_date" defaultValue={inv.due_date ?? ""} />
          </div>
          <div>
            <label className="label">Payment details</label>
            <div className="flex flex-wrap gap-2">
              {(templates ?? []).length ? (templates ?? []).map((t) => (
                <label key={t.id} className="cursor-pointer">
                  <input type="radio" name="payment_template_id" value={t.id} defaultChecked={inv.payment_template_id ? inv.payment_template_id === t.id : t.is_default} className="peer sr-only" />
                  <span className="inline-block rounded-full border border-brand-line px-3 py-1.5 text-sm peer-checked:border-brand-green peer-checked:bg-brand-green peer-checked:text-white">{t.name}</span>
                </label>
              )) : <span className="text-sm text-brand-mute">None set up yet.</span>}
            </div>
            <Link href="/office/settings/payments" className="mt-1 inline-block text-xs text-brand-green underline">Add or edit payment details</Link>
          </div>
        </div>

        <div className="card">
          <div className="mb-2 font-semibold">Lines</div>
          <InvoiceLines initial={initial} priceList={priceList} suppliers={suppliers} pricing={pricing} rates={rates} kits={kits} amountPaid={Number(inv.amount_paid)} />
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" name="show_section_subtotals" defaultChecked={inv.show_section_subtotals} className="h-5 w-5 accent-brand-green" />
            Show a subtotal under each section on the PDF
          </label>
        </div>

        <div className="card">
          <label className="label">Note on the {docName} (optional)</label>
          <textarea className="input min-h-16" name="notes" defaultValue={inv.notes ?? ""} placeholder="Printed above the payment details" />
        </div>

        <div className="flex flex-wrap gap-2">
          <SubmitButton name="intent" value="save">Save</SubmitButton>
          <SubmitButton name="intent" value="preview" className="btn-outline" pendingText="Building PDF…">Save &amp; preview PDF</SubmitButton>
        </div>

        {view !== "void" && <Attachments invoiceId={id} items={attachments} jobFiles={jobAtts} docWord={docName} />}

        {view !== "void" && (
          <div className="card space-y-3 border-brand-green">
            <div className="font-semibold">{isSent ? `Send the ${docName} again` : `Email the ${docName}`}</div>
            <div><label className="label">To (separate several with commas)</label>
              <input className="input" name="send_to" defaultValue={inv.sent_to ?? billTo} placeholder="accounts@company.co.uk" /></div>
            <div><label className="label">Greeting</label><input className="input" name="greeting" defaultValue="Hi," /></div>
            <div><label className="label">Message (optional)</label><textarea className="input min-h-16" name="message" placeholder="Anything to add in the email" /></div>
            <SubmitButton name="intent" value="send" className="btn-gold" pendingText="Sending…">{isSent ? "Save & send again" : `Save & send ${docName}`}</SubmitButton>
          </div>
        )}
      </form>

      {isSent && view !== "void" && view !== "paid" && (
        <form action={sendReminder} className="card mt-4 space-y-3">
          <input type="hidden" name="id" value={id} />
          <div className="font-semibold">Send a reminder</div>
          <p className="text-xs text-brand-mute">Subject: &quot;REMINDER: {inv.invoice_number} is still outstanding&quot;, with the {docName} attached.</p>
          <div className="grid gap-3 md:grid-cols-2">
            <div><label className="label">To</label><input className="input" name="send_to" defaultValue={inv.sent_to ?? billTo} /></div>
            <div><label className="label">Greeting</label><input className="input" name="greeting" defaultValue="Hi," /></div>
          </div>
          <SubmitButton className="btn-outline" pendingText="Sending…">Send reminder</SubmitButton>
        </form>
      )}

      {view !== "void" && (
        <div id="payments" className="card mt-4 scroll-mt-20">
          <div className="font-semibold">{isPf ? "Payments received" : "Payments & deposits"}</div>
          <p className="mb-2 text-xs text-brand-mute">{isPf
            ? "Record the deposit when it arrives. It will be deducted on the final invoice as \"Deposit paid\" with the date."
            : "Deposits from pro-formas show as \"Deposit paid\" with the date; other payments as \"Less Amount Paid\". Save the invoice first if you've changed the lines."}</p>
          {(payments ?? []).length > 0 && (
            <ul className="mb-3 divide-y divide-brand-line text-sm">
              {(payments ?? []).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span>
                    {formatDate(p.paid_on)} · {money(p.amount)}{p.method ? ` · ${p.method}` : ""}{p.note ? ` · ${p.note}` : ""}
                    {isPf && (deductedMap.get(p.id)
                      ? <> · <Link className="font-semibold text-brand-green underline" href={`/office/invoices/${deductedMap.get(p.id)!.id}`}>deducted on {deductedMap.get(p.id)!.invoice_number}</Link></>
                      : <span className="text-brand-mute"> · not deducted yet</span>)}
                  </span>
                  <form action={deletePayment}>
                    <input type="hidden" name="id" value={id} /><input type="hidden" name="payment_id" value={p.id} />
                    <SubmitButton className="text-xs text-red-700 underline" pendingText="…">Remove</SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          )}
          {(due > 0 || Number(inv.total) === 0) && (
            <form action={recordPayment} className="grid gap-2 md:grid-cols-5">
              <input type="hidden" name="id" value={id} />
              <input className="input" name="amount" inputMode="decimal" defaultValue={due > 0 ? due.toFixed(2) : ""} placeholder="Amount £" aria-label="Amount" />
              <input className="input" type="date" name="paid_on" defaultValue={todayLondon()} aria-label="Date paid" />
              <select className="input" name="method" defaultValue="Bank transfer">
                <option>Bank transfer</option><option>Deposit</option><option>Cash</option><option>Card</option><option>Cheque</option><option>Other</option>
              </select>
              <input className="input" name="note" placeholder="Note (optional)" />
              <SubmitButton className="btn-primary" pendingText="Saving…">Record payment</SubmitButton>
            </form>
          )}
          {due <= 0 && Number(inv.total) > 0 && <p className="text-sm font-semibold text-brand-green">Paid in full.</p>}
        </div>
      )}

      {waiting.length > 0 && (
        <form action={deductDeposits} className="card mt-4 space-y-2 border-brand-gold">
          <input type="hidden" name="id" value={id} />
          <div className="font-semibold">Deposits paid on pro-formas</div>
          <p className="text-xs text-brand-mute">Not yet taken off any invoice. Tick to deduct them here.</p>
          {waiting.map((d) => (
            <label key={d.payment_id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="payment_id" value={d.payment_id} defaultChecked={(!!inv.quote_id && d.quote_id === inv.quote_id) || (!!inv.job_id && d.job_id === inv.job_id)} className="h-5 w-5 accent-brand-green" />
              <span>{d.proforma_number} · {money(d.amount)} paid {formatDate(d.paid_on)}</span>
            </label>
          ))}
          <SubmitButton className="btn-gold" pendingText="Deducting…">Deduct from this invoice</SubmitButton>
        </form>
      )}

      {(events ?? []).length > 0 && (
        <div className="card mt-4 text-sm">
          <div className="mb-2 font-semibold">History</div>
          <ul className="space-y-1">
            {(events ?? []).map((e, i) => <li key={i}><span className="text-brand-mute">{formatDateTime(e.created_at)}</span> · {e.detail}</li>)}
          </ul>
        </div>
      )}

      <div className="mt-6 flex gap-4">
        {view === "draft" && !isSent ? (
          <form action={deleteDraftInvoice}>
            <input type="hidden" name="id" value={id} />
            <SubmitButton className="text-sm text-red-700 underline" pendingText="Deleting…">Delete this draft</SubmitButton>
          </form>
        ) : view !== "void" && (
          <form action={voidInvoice}>
            <input type="hidden" name="id" value={id} />
            <label className="mr-2 text-sm"><input type="checkbox" required className="mr-1" />Yes, void it</label>
            <SubmitButton className="text-sm text-red-700 underline" pendingText="Voiding…">{isPf ? "Void pro-forma" : "Void invoice"}</SubmitButton>
          </form>
        )}
      </div>
    </>
  );
}
