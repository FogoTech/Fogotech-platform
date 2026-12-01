// Deposits paid on pro-formas, and deducting them on the final invoice.
import type { createClient } from "@/lib/supabase/server";

type DB = Awaited<ReturnType<typeof createClient>>;

export type AvailableDeposit = {
  payment_id: string; amount: number; paid_on: string; method: string | null;
  proforma_id: string; proforma_number: string; quote_id: string | null; job_id: string | null;
};

/** Payments received on this customer's pro-formas that haven't been deducted on an invoice yet. */
export async function availableDeposits(supabase: DB, customerId: string): Promise<AvailableDeposit[]> {
  const { data: pfs } = await supabase.from("invoices").select("id, invoice_number, quote_id, job_id")
    .eq("customer_id", customerId).eq("kind", "proforma").neq("status", "void");
  if (!pfs?.length) return [];
  const { data: pays } = await supabase.from("invoice_payments").select("id, invoice_id, amount, paid_on, method")
    .in("invoice_id", pfs.map((p) => p.id)).order("paid_on");
  if (!pays?.length) return [];
  const { data: used } = await supabase.from("invoice_payments").select("source_payment_id").in("source_payment_id", pays.map((p) => p.id));
  const taken = new Set((used ?? []).map((u) => u.source_payment_id));
  return pays.filter((p) => !taken.has(p.id)).map((p) => {
    const pf = pfs.find((x) => x.id === p.invoice_id)!;
    return { payment_id: p.id, amount: Number(p.amount), paid_on: p.paid_on, method: p.method, proforma_id: pf.id, proforma_number: pf.invoice_number, quote_id: pf.quote_id, job_id: pf.job_id };
  });
}

/** Deducts deposits on a final invoice. With no payment ids, takes every deposit from pro-formas for the same estimate or job. */
export async function applyDeposits(supabase: DB, invoiceId: string, userId: string, paymentIds?: string[]) {
  const { data: inv } = await supabase.from("invoices").select("id, invoice_number, kind, customer_id, quote_id, job_id, status").eq("id", invoiceId).single();
  if (!inv || inv.kind !== "invoice" || inv.status === "void") return 0;
  const all = await availableDeposits(supabase, inv.customer_id);
  const pick = paymentIds
    ? all.filter((d) => paymentIds.includes(d.payment_id))
    : all.filter((d) => (inv.quote_id && d.quote_id === inv.quote_id) || (inv.job_id && d.job_id === inv.job_id));
  if (!pick.length) return 0;
  const { error } = await supabase.from("invoice_payments").insert(pick.map((d) => ({
    invoice_id: invoiceId, amount: d.amount, paid_on: d.paid_on, method: "Deposit", is_deposit: true, source_payment_id: d.payment_id,
    note: `Deposit paid on ${d.proforma_number}`, created_by: userId,
  })));
  if (error) throw new Error(error.message);
  await supabase.from("invoice_events").insert(pick.map((d) => ({
    invoice_id: invoiceId, kind: "payment", created_by: userId, detail: `Deposit of £${d.amount.toFixed(2)} paid on ${d.proforma_number} (${d.paid_on}) deducted`,
  })));
  for (const pf of new Set(pick.map((d) => d.proforma_id))) {
    await supabase.from("invoice_events").insert({ invoice_id: pf, kind: "deducted", created_by: userId, detail: `Deposit deducted on ${inv.invoice_number}` });
  }
  return pick.length;
}
