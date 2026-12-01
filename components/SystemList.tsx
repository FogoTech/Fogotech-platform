import Link from "next/link";
import { systemIcon } from "@/lib/systems";
import type { SystemRow } from "@/lib/site-systems";

/** Cards for the systems at a site. hrefFor builds the link for each. */
export function SystemList({ systems, hrefFor, empty }: { systems: SystemRow[]; hrefFor: (id: string) => string; empty?: string }) {
  if (!systems.length) return <div className="card text-sm text-brand-mute">{empty ?? "No systems recorded yet."}</div>;
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {systems.map((s) => (
        <Link key={s.id} href={hrefFor(s.id)} className="card flex min-w-0 gap-3 hover:border-brand-green">
          {s.thumb ? <img src={s.thumb} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover ring-1 ring-brand-line" />
            : <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-brand-bg text-3xl">{systemIcon(s.system_type)}</div>}
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-semibold">{s.name || s.system_type}</div>
            <div className="text-brand-mute">{[s.name ? s.system_type : null, s.sub_type, s.location].filter(Boolean).join(" · ")}</div>
            {s.parts.length > 0 && (
              <div className="mt-1 line-clamp-2 text-xs">
                {s.parts.slice(0, 4).map((p) => [p.quantity > 1 ? `${p.quantity}×` : "", p.part, p.model ? `(${[p.make, p.model].filter(Boolean).join(" ")})` : p.make ? `(${p.make})` : ""].filter(Boolean).join(" ")).join(", ")}
                {s.parts.length > 4 ? ` +${s.parts.length - 4} more` : ""}
              </div>
            )}
            <div className="mt-1 text-xs text-brand-mute">{s.photos} photo{s.photos === 1 ? "" : "s"} · {s.manuals} manual{s.manuals === 1 ? "" : "s"}{s.notes ? " · notes" : ""}</div>
          </div>
        </Link>
      ))}
    </div>
  );
}

/** Read-only details of one system (engineers). */
export function SystemDetails({ s }: { s: SystemRow }) {
  return (
    <div className="card space-y-3 text-sm">
      <div>
        <div className="text-lg font-semibold">{systemIcon(s.system_type)} {s.name || s.system_type}</div>
        <div className="text-brand-mute">{[s.name ? s.system_type : null, s.sub_type, s.location, s.installed_by ? `installed by ${s.installed_by}` : null, s.installed_on].filter(Boolean).join(" · ")}</div>
      </div>
      {s.parts.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-brand-mute"><tr><th className="py-1">Part</th><th>Make / model</th><th className="text-right">Qty</th></tr></thead>
          <tbody className="divide-y divide-brand-line">
            {s.parts.map((p, i) => (
              <tr key={i} className="align-top">
                <td className="py-1.5 pr-2">{p.part}{p.notes && <div className="text-xs text-brand-mute">{p.notes}</div>}</td>
                <td className="pr-2">{[p.make, p.model].filter(Boolean).join(" ")}</td>
                <td className="text-right">{p.quantity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {s.notes && <div><div className="font-semibold">Notes</div><pre className="mt-1 whitespace-pre-wrap rounded-lg bg-brand-bg p-3 font-mono text-xs">{s.notes}</pre></div>}
    </div>
  );
}
