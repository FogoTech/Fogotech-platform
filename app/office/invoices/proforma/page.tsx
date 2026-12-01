import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { Notice, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { createProforma } from "@/app/actions/invoices";
import { sectionsOf } from "@/lib/estimates";
import { money } from "@/lib/money";

export default async function NewProforma({ searchParams }: { searchParams: Promise<{ quote?: string; job?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const { data: job } = sp.job ? await supabase.from("jobs").select("id, job_number, title, quote_id, customers(name)").eq("id", sp.job).maybeSingle() : { data: null };
  const quoteId = sp.quote ?? job?.quote_id ?? null;
  const { data: q } = quoteId ? await supabase.from("quotes").select("id, quote_number, reference, total, customers(name)").eq("id", quoteId).maybeSingle() : { data: null };
  if (!q && !job) notFound();
  const { data: lines } = q
    ? await supabase.from("quote_lines").select("id, kind, description, quantity, unit_price, line_total, optional").eq("quote_id", q.id).order("sort_order")
    : { data: [] };
  const sections = sectionsOf(lines ?? []);
  const { data: existing } = q
    ? await supabase.from("invoices").select("id, invoice_number, total, amount_paid, status").eq("kind", "proforma").eq("quote_id", q.id).order("created_at")
    : await supabase.from("invoices").select("id, invoice_number, total, amount_paid, status").eq("kind", "proforma").eq("job_id", job!.id).order("created_at");
  const customer = ((q?.customers ?? job?.customers) as unknown as { name: string } | null)?.name;
  const back = q ? `/office/estimates/${q.id}` : `/office/jobs/${job!.id}`;
  const hidden = <>{q && <input type="hidden" name="quote_id" value={q.id} />}{job && <input type="hidden" name="job_id" value={job.id} />}</>;

  return (
    <>
      <Link href={back} className="mb-2 inline-block text-sm text-brand-green hover:underline">← {q ? `Estimate ${q.quote_number}` : `${job!.job_number} ${job!.title}`}</Link>
      <PageHeader title="New pro-forma" />
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      <p className="mb-4 text-sm text-brand-mute">
        A pro-forma asks {customer ?? "the customer"} for payment up front{q ? <> against estimate <b>{q.quote_number}</b> ({money(q.total)})</> : null}.
        Payments you record on it are taken off the final invoice automatically, shown as &quot;Deposit paid&quot;.
      </p>
      {(existing ?? []).length > 0 && (
        <div className="card mb-4 text-sm">
          <div className="mb-1 font-semibold">Pro-formas already raised</div>
          {(existing ?? []).map((p) => (
            <Link key={p.id} href={`/office/invoices/${p.id}`} className="block text-brand-green underline">
              {p.invoice_number} · {money(p.total)}{Number(p.amount_paid) > 0 ? ` · £${Number(p.amount_paid).toFixed(2)} received` : ""}{p.status === "void" ? " · void" : ""}
            </Link>
          ))}
        </div>
      )}

      <form action={createProforma} className="card space-y-3 border-brand-green">
        {hidden}<input type="hidden" name="mode" value="deposit" />
        <div className="font-semibold">Deposit / upfront payment</div>
        <div>
          <label className="label">Description</label>
          <input className="input" name="description" defaultValue={q ? `Upfront payment / Deposit towards goods as per Estimate no. ${q.quote_number}` : "Upfront payment / Deposit"} />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div><label className="label">Amount £</label><input className="input w-36" name="amount" inputMode="decimal" placeholder="0.00" /></div>
          <SubmitButton className="btn-gold" pendingText="Creating…">Create pro-forma</SubmitButton>
        </div>
        {q && Number(q.total) > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-brand-mute">Or one tap:</span>
            {[25, 30, 50, 100].map((p) => (
              <SubmitButton key={p} name="percent" value={String(p)} className="btn-outline px-3 py-1.5 text-sm" pendingText="…">
                {p}% · {money(Math.round(Number(q.total) * p) / 100)}
              </SubmitButton>
            ))}
          </div>
        )}
      </form>

      {q && sections.length > 0 && (
        <form action={createProforma} className="mt-6 space-y-3">
          {hidden}<input type="hidden" name="mode" value="sections" />
          <div className="font-semibold">Or put chosen sections of the estimate on it</div>
          {sections.map((s, i) => (
            <label key={i} className="card flex cursor-pointer items-start gap-3 hover:border-brand-green">
              <input type="checkbox" name="section" value={i} className="mt-1 h-5 w-5 accent-brand-green" />
              <div className="flex-1 text-sm">
                <div className="flex justify-between gap-2 font-semibold"><span>{s.heading?.description || "General items"}</span><span>{money(s.total)}</span></div>
                <div className="mt-1 text-xs text-brand-mute">{s.lines.filter((l) => l.kind === "item").map((l) => (l.description ?? "").split("\n")[0]).join(" · ")}</div>
              </div>
            </label>
          ))}
          <SubmitButton className="btn-outline" pendingText="Creating…">Create pro-forma with these sections</SubmitButton>
        </form>
      )}
    </>
  );
}
