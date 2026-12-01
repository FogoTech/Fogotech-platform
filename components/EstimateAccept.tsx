"use client";

import { useActionState, useMemo, useState } from "react";
import { createPortal, useFormStatus } from "react-dom";
import { acceptOnline, declineOnline, type OnlineResult } from "@/app/actions/public-estimates";
import { safeAction } from "@/lib/safe-action";

const acceptOnlineSafe = safeAction(acceptOnline);
const declineOnlineSafe = safeAction(declineOnline);

export type PubLine = { id: string; kind: string; description: string; quantity: number; unit_price: number; line_total: number; optional: boolean; optional_label: string | null };

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Btn({ children, className }: { children: React.ReactNode; className: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={className} disabled={pending}>{pending ? "Sending…" : children}</button>;
}

/** The estimate, with tick boxes for optional items, a live total and accept/decline. */
export function EstimateAccept({ token, lines, baseTotal, sectionSubtotals, open }: {
  token: string; lines: PubLine[]; baseTotal: number; sectionSubtotals: boolean; open: boolean;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [accState, accAction] = useActionState<OnlineResult, FormData>(acceptOnlineSafe, null);
  const [decState, decAction] = useActionState<OnlineResult, FormData>(declineOnlineSafe, null);
  const [declining, setDeclining] = useState(false);
  const extra = useMemo(() => lines.filter((l) => l.optional && picked.has(l.id)).reduce((a, l) => a + Number(l.line_total), 0), [lines, picked]);
  const done = (accState?.ok && accState) || (decState?.ok && decState);

  // Group into sections; optional items listed under their section's subtotal
  const sections: { heading: string | null; items: PubLine[]; notes: PubLine[]; opts: PubLine[]; total: number }[] = [];
  for (const l of lines) {
    if (l.kind === "heading" || !sections.length) sections.push({ heading: l.kind === "heading" ? l.description : null, items: [], notes: [], opts: [], total: 0 });
    const s = sections[sections.length - 1];
    if (l.kind === "heading") continue;
    if (l.kind === "text") s.items.push(l);
    else if (l.optional) s.opts.push(l);
    else { s.items.push(l); s.total += Number(l.line_total); }
  }
  const hasHeadings = lines.some((l) => l.kind === "heading");

  if (done) {
    return (
      <div className="card border-brand-green text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-green text-2xl text-white">✓</div>
        {done.kind === "accepted" ? (
          <>
            <h2 className="text-xl font-bold">Thank you – estimate accepted</h2>
            <p className="mt-2 text-brand-mute">Accepted total {gbp(Number(done.total ?? baseTotal + extra))}. We&apos;ll be in touch shortly to arrange the next steps.</p>
          </>
        ) : (
          <>
            <h2 className="text-xl font-bold">Thanks for letting us know</h2>
            <p className="mt-2 text-brand-mute">We&apos;ve noted that you won&apos;t be going ahead. If anything changes, just get in touch.</p>
          </>
        )}
      </div>
    );
  }

  return (
    <form action={accAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <div className="overflow-hidden rounded-xl border border-brand-line bg-white">
        {sections.map((s, i) => (
          <div key={i} className="border-b border-brand-line px-4 py-3 last:border-0">
            {s.heading && <div className="mb-1 font-semibold">{s.heading}</div>}
            {s.items.map((l) => (
              <div key={l.id} className="flex justify-between gap-3 py-1 text-sm">
                <span className="whitespace-pre-line">{l.description}{l.kind === "item" && Number(l.quantity) !== 1 ? <span className="text-brand-mute"> × {Number(l.quantity)}</span> : null}</span>
                {l.kind === "item" && <span className="shrink-0">{gbp(Number(l.line_total))}</span>}
              </div>
            ))}
            {sectionSubtotals && hasHeadings && s.total > 0 && (
              <div className="mt-1 flex justify-end gap-6 text-sm font-semibold"><span>Subtotal</span><span>{gbp(s.total)}</span></div>
            )}
            {s.opts.map((l) => (
              <label key={l.id} className={`mt-2 flex cursor-pointer items-start gap-3 rounded-lg border-l-4 border-amber-600 p-2 text-sm ${open ? "bg-amber-50" : "bg-stone-50"}`}>
                {open && (
                  <input type="checkbox" name="optional" value={l.id} className="mt-0.5 h-5 w-5 shrink-0 accent-amber-600" checked={picked.has(l.id)}
                    onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(l.id); else n.delete(l.id); return n; })} />
                )}
                <span className="flex-1">
                  <span className="block text-xs font-semibold text-amber-800">{l.optional_label || "Optional upgrade"}{open ? " – tick to add" : " – not included"}</span>
                  <span className="whitespace-pre-line">{l.description}{Number(l.quantity) !== 1 ? ` × ${Number(l.quantity)}` : ""}</span>
                </span>
                <span className="shrink-0 font-semibold">{gbp(Number(l.line_total))}</span>
              </label>
            ))}
          </div>
        ))}
        <div className="space-y-1 bg-brand-bg px-4 py-3 text-sm">
          <div className="flex justify-between"><span>Estimate total</span><span>{gbp(baseTotal)}</span></div>
          {extra > 0 && <div className="flex justify-between text-amber-800"><span>Optional items added</span><span>+ {gbp(extra)}</span></div>}
          <div className="flex justify-between rounded bg-brand-green px-3 py-2 text-base font-bold text-white"><span>Total</span><span>{gbp(baseTotal + extra)}</span></div>
        </div>
      </div>

      {open && !declining && (
        <div className="card space-y-3">
          {accState && !accState.ok && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{accState.error}</div>}
          <div><label className="label" htmlFor="name">Your name</label><input className="input" id="name" name="name" required autoComplete="name" /></div>
          <div><label className="label" htmlFor="note">Anything we should know? (optional)</label><textarea className="input min-h-16" id="note" name="note" placeholder="e.g. best days to come, access details" /></div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="agree" required className="mt-0.5 h-5 w-5 accent-brand-green" />
            I accept this estimate{extra > 0 ? " including the optional items I've ticked" : ""}, for a total of {gbp(baseTotal + extra)}.
          </label>
          <Btn className="btn-gold w-full py-3 text-base">Accept estimate</Btn>
          <button type="button" className="w-full text-sm text-brand-mute underline" onClick={() => setDeclining(true)}>I don&apos;t want to go ahead</button>
        </div>
      )}
      {open && declining && <DeclineBox token={token} action={decAction} state={decState} onBack={() => setDeclining(false)} />}
    </form>
  );
}

function DeclineBox({ token, action, state, onBack }: { token: string; action: (fd: FormData) => void; state: OnlineResult; onBack: () => void }) {
  return (
    <div className="card space-y-3">
      {state && !state.ok && <div className="rounded bg-red-50 p-2 text-sm text-red-700">{state.error}</div>}
      <div className="font-semibold">Not going ahead?</div>
      <input type="hidden" name="token" value={token} form="decline-form" />
      <div><label className="label" htmlFor="dname">Your name (optional)</label><input className="input" id="dname" name="name" form="decline-form" /></div>
      <div><label className="label" htmlFor="dnote">Could you tell us why? (optional)</label><textarea className="input min-h-16" id="dnote" name="note" form="decline-form" /></div>
      <div className="flex gap-2">
        <button type="submit" form="decline-form" className="btn-outline">Decline estimate</button>
        <button type="button" className="text-sm underline" onClick={onBack}>Back</button>
      </div>
      <DeclineFormShell action={action} />
    </div>
  );
}

/** The decline form element lives outside the accept form (forms can't be nested); inputs join it via form="decline-form". */
function DeclineFormShell({ action }: { action: (fd: FormData) => void }) {
  return <PortalForm id="decline-form" action={action} />;
}

function PortalForm({ id, action }: { id: string; action: (fd: FormData) => void }) {
  if (typeof document === "undefined") return null;
  return createPortal(<form id={id} action={action} />, document.body);
}
