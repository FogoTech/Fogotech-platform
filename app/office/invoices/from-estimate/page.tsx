import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { Notice, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { invoiceFromEstimate } from "@/app/actions/estimates";
import { createInvoice } from "@/app/actions/invoices";
import { sectionsOf } from "@/lib/estimates";
import { money } from "@/lib/money";

export default async function FromEstimate({ searchParams }: { searchParams: Promise<{ job?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const { data: job } = await supabase.from("jobs").select("id, job_number, title, quote_id").eq("id", sp.job ?? "").maybeSingle();
  if (!job?.quote_id) notFound();
  const [{ data: q }, { data: lines }] = await Promise.all([
    supabase.from("quotes").select("id, quote_number, reference, total").eq("id", job.quote_id).single(),
    supabase.from("quote_lines").select("id, kind, description, quantity, unit_price, line_total, invoice_id, optional, invoices(invoice_number)").eq("quote_id", job.quote_id).order("sort_order"),
  ]);
  const sections = sectionsOf((lines ?? []) as unknown as { id: string; kind: string; description: string | null; quantity: number; unit_price: number; line_total: number; invoice_id: string | null; invoices: { invoice_number: string } | null }[]);

  return (
    <>
      <Link href={`/office/jobs/${job.id}`} className="mb-2 inline-block text-sm text-brand-green hover:underline">← {job.job_number} {job.title}</Link>
      <PageHeader title="Create invoice" />
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      <p className="mb-4 text-sm text-brand-mute">
        This job is from estimate <Link className="underline" href={`/office/estimates/${q?.id}`}>{q?.quote_number}</Link> ({money(q?.total ?? 0)}).
        Tick the sections to put on this invoice – the rest can go on a later invoice.
      </p>
      <form action={invoiceFromEstimate} className="space-y-3">
        <input type="hidden" name="job_id" value={job.id} />
        {sections.map((s, i) => {
          const done = s.lines.find((l) => l.invoice_id);
          return (
            <label key={i} className={`card flex items-start gap-3 ${done ? "opacity-60" : "cursor-pointer hover:border-brand-green"}`}>
              <input type="checkbox" name="section" value={i} defaultChecked={!done} disabled={!!done} className="mt-1 h-5 w-5 accent-brand-green" />
              <div className="flex-1 text-sm">
                <div className="flex justify-between gap-2 font-semibold">
                  <span>{s.heading?.description || "General items"}</span><span>{money(s.total)}</span>
                </div>
                <div className="mt-1 text-xs text-brand-mute">
                  {s.lines.filter((l) => l.kind === "item").map((l) => (l.description ?? "").split("\n")[0]).join(" · ")}
                </div>
                {done && <div className="mt-1 text-xs font-semibold text-brand-green">Already invoiced on {done.invoices?.invoice_number}</div>}
              </div>
            </label>
          );
        })}
        <SubmitButton className="btn-gold" pendingText="Creating…">Create invoice</SubmitButton>
      </form>
      <form action={createInvoice} className="mt-6">
        <input type="hidden" name="job_id" value={job.id} /><input type="hidden" name="blank" value="1" />
        <SubmitButton className="text-sm text-brand-green underline" pendingText="Creating…">Or start a blank invoice for this job</SubmitButton>
      </form>
    </>
  );
}
