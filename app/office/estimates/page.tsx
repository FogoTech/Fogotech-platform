import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { Notice, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { createEstimate, saveEstimateTerms } from "@/app/actions/estimates";
import { ESTIMATE_STYLE, estimateStatus, type EstimateView } from "@/lib/estimates";
import { formatDate } from "@/lib/labels";
import { money } from "@/lib/money";

const FILTERS: { key: string; label: string; match: (v: EstimateView) => boolean }[] = [
  { key: "open", label: "Open", match: (v) => v === "draft" || v === "sent" },
  { key: "accepted", label: "Accepted", match: (v) => v === "accepted" },
  { key: "expired", label: "Expired", match: (v) => v === "expired" },
  { key: "declined", label: "Declined", match: (v) => v === "declined" },
  { key: "all", label: "All", match: () => true },
];

type Row = { id: string; quote_number: string; status: string; issue_date: string | null; valid_until: string | null; total: number;
  reference: string | null; customers: { name: string } | null; sites: { name: string } | null };

export default async function Estimates({ searchParams }: { searchParams: Promise<{ f?: string; q?: string; error?: string; terms?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const [{ data }, { data: customers }, { data: settings }] = await Promise.all([
    supabase.from("quotes").select("id, quote_number, status, issue_date, valid_until, total, reference, customers(name), sites(name)")
      .order("created_at", { ascending: false }).limit(500),
    supabase.from("customers").select("id, name").order("name"),
    supabase.from("company_settings").select("estimate_terms").maybeSingle(),
  ]);
  const all = ((data ?? []) as unknown as Row[]).map((r) => ({ ...r, view: estimateStatus(r) }));
  const filter = FILTERS.find((f) => f.key === (sp.f ?? "open")) ?? FILTERS[0];
  const q = (sp.q ?? "").trim().toLowerCase();
  const rows = all.filter((r) => filter.match(r.view) && (!q || [r.quote_number, r.customers?.name, r.sites?.name, r.reference].filter(Boolean).join(" ").toLowerCase().includes(q)));
  const openValue = all.filter((r) => r.view === "sent").reduce((a, r) => a + Number(r.total), 0);

  return (
    <>
      <PageHeader title="Estimates" />
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      {sp.terms && <Notice tone="success">Default terms saved.</Notice>}

      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <div className="card"><div className="text-xs text-brand-mute">Sent, awaiting reply</div><div className="text-2xl font-bold">{money(openValue)}</div></div>
        <form action={createEstimate} className="card space-y-2 md:col-span-2">
          <div className="text-sm font-semibold">New estimate</div>
          <div className="flex flex-wrap gap-2">
            <select className="input min-w-0 flex-1" name="customer_id" required defaultValue="">
              <option value="" disabled>Choose customer…</option>
              {(customers ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <SubmitButton className="btn-gold" pendingText="Creating…">Create</SubmitButton>
          </div>
          <p className="text-xs text-brand-mute">You can also start one from a job or a site page. New customer? Add them under Customers first.</p>
        </form>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Link key={f.key} href={`/office/estimates?f=${f.key}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={`rounded-full border px-3 py-1 text-sm ${f.key === filter.key ? "border-brand-green bg-brand-green text-white" : "border-brand-line bg-white"}`}>{f.label}</Link>
        ))}
        <form className="ml-auto"><input type="hidden" name="f" value={filter.key} /><input className="input w-56" name="q" defaultValue={sp.q ?? ""} placeholder="Search" /></form>
      </div>

      {rows.length ? (
        <div className="overflow-hidden rounded-xl border border-brand-line bg-white shadow-sm">
          <ul className="divide-y divide-brand-line">
            {rows.map((r) => {
              const st = ESTIMATE_STYLE[r.view];
              return (
                <li key={r.id}>
                  <Link href={`/office/estimates/${r.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-brand-bg">
                    <div className="min-w-0 text-sm">
                      <div className="font-semibold"><span className="text-brand-mute">{r.quote_number}</span> {r.customers?.name}</div>
                      <div className="mt-0.5 text-xs text-brand-mute">
                        {[r.reference, r.sites?.name, r.issue_date ? formatDate(r.issue_date) : null, r.valid_until && (r.view === "sent" || r.view === "expired") ? `expires ${formatDate(r.valid_until)}` : null].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold">{money(r.total)}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.cls}`}>{st.label}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : <div className="card text-sm text-brand-mute">No estimates here yet.</div>}

      <details className="card mt-8">
        <summary className="cursor-pointer font-semibold text-brand-green">Default terms on new estimates</summary>
        <form action={saveEstimateTerms} className="mt-3 space-y-2">
          <textarea className="input min-h-24" name="estimate_terms" defaultValue={settings?.estimate_terms ?? ""} />
          <p className="text-xs text-brand-mute">&quot;Quote Valid For 30 Days&quot; is added above this automatically, using each estimate&apos;s own number of days.</p>
          <SubmitButton>Save default terms</SubmitButton>
        </form>
      </details>
    </>
  );
}
