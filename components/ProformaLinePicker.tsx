"use client";

import { useState } from "react";
import { money } from "@/lib/money";
import { SubmitButton } from "@/components/SubmitButton";

type L = { id: string; kind: string; description: string | null; quantity: number; unit_price: number; line_total: number };
type S = { heading: string | null; lines: L[] };

/** Tick individual lines of the estimate (or a whole section at once) to put on the pro-forma. */
export function ProformaLinePicker({ sections }: { sections: S[] }) {
  const [on, setOn] = useState<Set<string>>(new Set());
  const flip = (ids: string[], value: boolean) => setOn((cur) => {
    const n = new Set(cur);
    ids.forEach((id) => (value ? n.add(id) : n.delete(id)));
    return n;
  });
  const all = sections.flatMap((s) => s.lines);
  const total = all.filter((l) => l.kind === "item" && on.has(l.id)).reduce((a, l) => a + Number(l.line_total || 0), 0);
  const items = all.filter((l) => l.kind === "item" && on.has(l.id)).length;

  return (
    <div className="space-y-3">
      {sections.map((s, i) => {
        const ids = s.lines.map((l) => l.id);
        const ticked = ids.filter((id) => on.has(id)).length;
        const subtotal = s.lines.filter((l) => l.kind === "item").reduce((a, l) => a + Number(l.line_total || 0), 0);
        return (
          <div key={i} className="card p-0 text-sm">
            <label className="flex cursor-pointer items-center gap-3 border-b border-brand-line px-4 py-3">
              <input type="checkbox" className="h-5 w-5 accent-brand-green" checked={ticked === ids.length && ids.length > 0}
                ref={(el) => { if (el) el.indeterminate = ticked > 0 && ticked < ids.length; }}
                onChange={(e) => flip(ids, e.target.checked)} />
              <span className="flex-1 font-semibold">{s.heading || "General items"}</span>
              <span className="text-brand-mute">{money(subtotal)}</span>
            </label>
            <div className="divide-y divide-brand-line">
              {s.lines.map((l) => {
                const [first, ...rest] = (l.description ?? "").split("\n");
                return (
                  <label key={l.id} className={`flex cursor-pointer items-start gap-3 px-4 py-2.5 ${on.has(l.id) ? "bg-brand-green-light" : ""}`}>
                    <input type="checkbox" name="line" value={l.id} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-green"
                      checked={on.has(l.id)} onChange={(e) => flip([l.id], e.target.checked)} />
                    <span className="min-w-0 flex-1">
                      <span className={l.kind === "item" ? "" : "italic text-brand-mute"}>{first || "(note)"}</span>
                      {rest.length > 0 && <span className="block truncate text-xs text-brand-mute">{rest.join(" ")}</span>}
                      {l.kind === "item" && <span className="block text-xs text-brand-mute">{Number(l.quantity)} × {money(l.unit_price)}</span>}
                    </span>
                    {l.kind === "item" && <span className="shrink-0 font-medium">{money(l.line_total)}</span>}
                  </label>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-green bg-white p-3 shadow-lg md:bottom-4">
        <div className="text-sm">{items ? <><b>{items}</b> item{items === 1 ? "" : "s"} ticked · <b>{money(total)}</b></> : <span className="text-brand-mute">Tick the lines to include</span>}</div>
        <SubmitButton className="btn-gold" pendingText="Creating…" disabled={!items}>Create pro-forma with these lines</SubmitButton>
      </div>
    </div>
  );
}
