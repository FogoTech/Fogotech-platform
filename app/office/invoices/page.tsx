import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { Notice, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { CustomerPicker } from "@/components/CustomerPicker";
import { createInvoice, markPaid } from "@/app/actions/invoices";
import { STATUS_STYLE, invoiceStatus, type InvoiceStatusView } from "@/lib/invoices";
import { formatDate } from "@/lib/labels";
import { money } from "@/lib/money";

const FILTERS: { key: string; label: string; match: (v: InvoiceStatusView, kind: string) => boolean }[] = [
  { key: "outstanding", label: "Outstanding", match: (v, k) => k === "invoice" && (v === "sent" || v === "part_paid" || v === "overdue") },
  { key: "overdue", label: "Overdue", match: (v, k) => k === "invoice" && v === "overdue" },
  { key: "draft", label: "Drafts", match: (v, k) => k === "invoice" && v === "draft" },
  { key: "paid", label: "Paid", match: (v, k) => k === "invoice" && v === "paid" },
  { key: "proforma", label: "Pro-formas", match: (_v, k) => k === "proforma" },
  { key: "all", label: "All", match: () => true },
];

type Row = {
  id: string; invoice_number: string; kind: string; status: string; issue_date: string | null; due_date: string | null; total: number; amount_paid: number;
  reference: string | null; customers: { name: string } | null; sites: { name: string } | null;
};

export default async function Invoices({ searchParams }: { searchParams: Promise<{ f?: string; q?: string; error?: string; paid?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const [{ data }, { data: customers }] = await Promise.all([
    supabase.from("invoices").select("id, invoice_number, kind, status, issue_date, due_date, total, amount_paid, reference, customers(name), sites(name)")
      .order("created_at", { ascending: false }).limit(500),
    supabase.from("customers").select("id, name").order("name"),
  ]);
  const all = ((data ?? []) as unknown as Row[]).map((r) => ({ ...r, view: invoiceStatus(r) }));
  const filter = FILTERS.find((f) => f.key === (sp.f ?? "outstanding")) ?? FILTERS[0];
  const q = (sp.q ?? "").trim().toLowerCase();
  const rows = all.filter((r) => filter.match(r.view, r.kind) && (!q || [r.invoice_number, r.customers?.name, r.sites?.name, r.reference].filter(Boolean).join(" ").toLowerCase().includes(q)));
  const outstanding = all.filter((r) => FILTERS[0].match(r.view, r.kind)).reduce((a, r) => a + Number(r.total) - Number(r.amount_paid), 0);
  const overdue = all.filter((r) => r.kind === "invoice" && r.view === "overdue").reduce((a, r) => a + Number(r.total) - Number(r.amount_paid), 0);

  return (
    <>
      <PageHeader title="Invoices" action={<Link href="/office/settings/payments" className="btn-outline">Payment details</Link>} />
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      {sp.paid && <Notice tone="success">Marked as paid. Open the invoice to undo it.</Notice>}

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <div className="card"><div className="text-xs text-brand-mute">Outstanding</div><div className="text-2xl font-bold">{money(outstanding)}</div></div>
        <div className="card"><div className="text-xs text-brand-mute">Overdue</div><div className={`text-2xl font-bold ${overdue > 0 ? "text-red-700" : ""}`}>{money(overdue)}</div></div>
        <form action={createInvoice} className="card space-y-2">
          <div className="text-sm font-semibold">New invoice</div>
          <CustomerPicker customers={customers ?? []} />
          <SubmitButton className="btn-gold" pendingText="Creating…">Create</SubmitButton>
          <p className="text-xs text-brand-mute">For a job, use &quot;Create invoice&quot; on the job page – it fills everything in.</p>
        </form>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Link key={f.key} href={`/office/invoices?f=${f.key}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={`rounded-full border px-3 py-1 text-sm ${f.key === filter.key ? "border-brand-green bg-brand-green text-white" : "border-brand-line bg-white"}`}>{f.label}</Link>
        ))}
        <form className="ml-auto flex gap-2">
          <input type="hidden" name="f" value={filter.key} />
          <input className="input w-56" name="q" defaultValue={sp.q ?? ""} placeholder="Search" />
        </form>
      </div>

      {rows.length ? (
        <div className="overflow-hidden rounded-xl border border-brand-line bg-white shadow-sm">
          <ul className="divide-y divide-brand-line">
            {rows.map((r) => {
              const st = STATUS_STYLE[r.view];
              const dueAmt = Number(r.total) - Number(r.amount_paid);
              return (
                <li key={r.id} className="flex items-center hover:bg-brand-bg">
                  <Link href={`/office/invoices/${r.id}`} className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0 text-sm">
                      <div className="font-semibold"><span className="text-brand-mute">{r.invoice_number}</span> {r.customers?.name}</div>
                      <div className="mt-0.5 text-xs text-brand-mute">
                        {[r.reference, r.sites?.name, r.issue_date ? formatDate(r.issue_date) : null, r.due_date && r.view !== "paid" && r.view !== "draft" ? `due ${formatDate(r.due_date)}` : null].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right text-sm">
                        <div className="font-semibold">{money(r.total)}</div>
                        {Number(r.amount_paid) > 0 && dueAmt > 0 && <div className="text-xs text-brand-mute">{money(dueAmt)} due</div>}
                      </div>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
                    </div>
                  </Link>
                  {(r.view === "sent" || r.view === "overdue" || r.view === "part_paid") && dueAmt > 0 && (
                    <form action={markPaid} className="pr-3">
                      <input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value="list" />
                      <SubmitButton className="whitespace-nowrap rounded-full border border-brand-green px-2.5 py-1 text-xs font-semibold text-brand-green hover:bg-brand-green hover:text-white" pendingText="…">✓ {r.kind === "proforma" ? "Received" : "Paid"}</SubmitButton>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : <div className="card text-sm text-brand-mute">No invoices here yet.</div>}
    </>
  );
}
