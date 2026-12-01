import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { Logo } from "@/components/Logo";
import { EstimateAccept, type PubLine } from "@/components/EstimateAccept";

export const metadata: Metadata = { title: "Your estimate | FogoTech", robots: { index: false, follow: false } };

const ukDate = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "");

type Pub = {
  id: string; number: string; status: string; issue_date: string; valid_until: string | null; valid_days: number; reference: string | null;
  bill_to: string | null; total: number; notes: string | null; terms: string | null; show_section_subtotals: boolean;
  accepted_at: string | null; declined_at: string | null; responded_by_name: string | null; customer: string;
  site: { name: string; address: string } | null; company: { phone: string | null; email: string | null; address: string | null } | null; lines: PubLine[];
};

export default async function PublicEstimate({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = /^[0-9a-f-]{36}$/i.test(token);
  const supabase = await createClient();
  const { data } = valid ? await supabase.rpc("get_public_estimate", { p_token: token }) : { data: null };
  const e = data as Pub | null;

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const expired = !!e && e.status !== "accepted" && e.status !== "declined" && !!e.valid_until && e.valid_until < today;
  const open = !!e && (e.status === "sent" || e.status === "expired") && !expired;

  return (
    <main className="min-h-screen bg-brand-bg">
      <header className="border-b border-brand-line bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <a href="https://www.fogotech.co.uk"><Logo size="sm" /></a>
          {e?.company?.phone && <a className="text-sm font-semibold text-brand-green" href={`tel:${e.company.phone.replace(/\s/g, "")}`}>{e.company.phone}</a>}
        </div>
      </header>
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        {!e ? (
          <div className="card text-center">
            <h1 className="text-xl font-bold">Estimate not found</h1>
            <p className="mt-2 text-brand-mute">This link may be out of date. Please get in touch and we&apos;ll send it again.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h1 className="text-2xl font-bold text-brand-green-dark">Estimate {e.number}</h1>
                <p className="text-sm text-brand-mute">{[e.customer, e.site?.name, e.reference].filter(Boolean).join(" · ")}</p>
              </div>
              <p className="text-right text-sm text-brand-mute">{ukDate(e.issue_date)}{e.valid_until ? <><br />Valid until {ukDate(e.valid_until)}</> : null}</p>
            </div>

            {e.status === "accepted" && (
              <div className="rounded-lg bg-brand-green p-3 text-white">Accepted{e.responded_by_name ? ` by ${e.responded_by_name}` : ""} on {ukDate(e.accepted_at?.slice(0, 10) ?? null)}. Thank you – we&apos;ll be in touch.</div>
            )}
            {e.status === "declined" && <div className="rounded-lg bg-stone-200 p-3">This estimate was declined. If you&apos;ve changed your mind, please get in touch.</div>}
            {expired && <div className="rounded-lg bg-red-50 p-3 text-red-800">This estimate expired on {ukDate(e.valid_until)}. Please get in touch and we&apos;ll send you an updated one.</div>}
            {open && <p className="text-sm">Please check the estimate below. {e.lines.some((l) => l.optional) ? "Tick any optional items you'd like to add, then " : ""}accept at the bottom.</p>}

            <EstimateAccept token={token} lines={e.lines} baseTotal={Number(e.total)} sectionSubtotals={e.show_section_subtotals} open={open} />

            {(e.notes || e.terms) && (
              <div className="space-y-2 text-xs text-brand-mute">
                <p>Quote valid for {e.valid_days} days.</p>
                {e.notes && <p className="whitespace-pre-line">{e.notes}</p>}
                {e.terms && <p className="whitespace-pre-line">{e.terms}</p>}
              </div>
            )}
            <p className="text-center text-xs text-brand-mute">FogoTech Ltd{e.company?.email ? ` · ${e.company.email}` : ""} · www.fogotech.co.uk</p>
          </>
        )}
      </div>
    </main>
  );
}
