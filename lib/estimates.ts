import { todayLondon } from "@/lib/invoices";

export type EstimateView = "draft" | "sent" | "expired" | "accepted" | "declined";

export function estimateStatus(q: { status: string; valid_until: string | null }): EstimateView {
  if (q.status === "accepted" || q.status === "declined" || q.status === "draft") return q.status;
  if (q.valid_until && q.valid_until < todayLondon()) return "expired";
  return "sent";
}

export const ESTIMATE_STYLE: Record<EstimateView, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-stone-100 text-stone-700" },
  sent: { label: "Sent", cls: "bg-brand-gold-light text-brand-gold-dark" },
  expired: { label: "Expired", cls: "bg-red-50 text-red-700" },
  accepted: { label: "Accepted", cls: "bg-brand-green text-white" },
  declined: { label: "Declined", cls: "bg-stone-200 text-stone-500" },
};

export function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export type DocLine = { id?: string; kind: string; description: string | null; quantity: number | string; unit_price: number | string; line_total: number | string; invoice_id?: string | null; optional?: boolean };

/** Splits lines into sections: each heading starts a new one; lines before the first heading form an untitled section.
 *  Optional lines the customer didn't take are left out. */
export function sectionsOf<T extends DocLine>(all: T[]) {
  const lines = all.filter((l) => !l.optional);
  const out: { heading: T | null; lines: T[]; total: number }[] = [];
  for (const l of lines) {
    if (l.kind === "heading" || !out.length) out.push({ heading: l.kind === "heading" ? l : null, lines: [], total: 0 });
    const s = out[out.length - 1];
    if (l.kind !== "heading") { s.lines.push(l); if (l.kind === "item") s.total += Number(l.line_total) || 0; }
  }
  return out.filter((s) => s.heading || s.lines.length);
}

export { todayLondon };
