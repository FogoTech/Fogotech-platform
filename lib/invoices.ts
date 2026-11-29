/** Payment terms offered on invoices. "receipt" (due on receipt) is the default. */
export const TERMS = [
  { value: "receipt", label: "Due on receipt" },
  { value: "7", label: "7 days" },
  { value: "14", label: "14 days" },
  { value: "30", label: "30 days" },
  { value: "eom", label: "End of following month" },
  { value: "custom", label: "Custom due date" },
] as const;

export function termsLabel(v: string | null | undefined) {
  return TERMS.find((t) => t.value === v)?.label ?? "Due on receipt";
}

/** Works out the due date (YYYY-MM-DD) from the invoice date and terms. */
export function dueDateFor(issue: string, terms: string, custom?: string | null) {
  const d = new Date(`${issue}T12:00:00Z`);
  if (terms === "custom" && custom) return custom;
  if (terms === "eom") {
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0, 12));
    return end.toISOString().slice(0, 10);
  }
  const days = Number(terms);
  if (Number.isFinite(days) && days > 0) d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function todayLondon() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

export type InvoiceStatusView = "draft" | "sent" | "overdue" | "part_paid" | "paid" | "void";

export function invoiceStatus(i: { status: string; due_date: string | null; total: number | string; amount_paid: number | string }): InvoiceStatusView {
  if (i.status === "void") return "void";
  if (i.status === "draft") return "draft";
  if (i.status === "paid") return "paid";
  const due = Number(i.total) - Number(i.amount_paid);
  if (due > 0 && i.due_date && i.due_date < todayLondon()) return "overdue";
  if (Number(i.amount_paid) > 0) return "part_paid";
  return "sent";
}

export const STATUS_STYLE: Record<InvoiceStatusView, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-stone-100 text-stone-700" },
  sent: { label: "Awaiting payment", cls: "bg-brand-gold-light text-brand-gold-dark" },
  part_paid: { label: "Part paid", cls: "bg-blue-50 text-blue-800" },
  overdue: { label: "Overdue", cls: "bg-red-50 text-red-700" },
  paid: { label: "Paid", cls: "bg-brand-green text-white" },
  void: { label: "Void", cls: "bg-stone-200 text-stone-500 line-through" },
};

/** "Customer name\naddress lines" for the invoice's Bill to box. */
export function billToFor(c: {
  name: string; billing_address_line1?: string | null; billing_address_line2?: string | null; billing_town?: string | null; billing_postcode?: string | null;
}) {
  return [c.name, c.billing_address_line1, c.billing_address_line2, c.billing_town, c.billing_postcode].filter(Boolean).join("\n");
}
