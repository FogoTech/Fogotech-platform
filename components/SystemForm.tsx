"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { saveSystem } from "@/app/actions/systems";
import { SYSTEM_TYPES, type SystemPart } from "@/lib/systems";

export type SystemValues = {
  id?: string; system_type?: string; sub_type?: string | null; name?: string | null; location?: string | null;
  installed_on?: string | null; installed_by?: string | null; notes?: string | null; parts?: SystemPart[];
};

const blank = (): SystemPart => ({ part: "", make: "", model: "", quantity: 1, notes: "" });

/** System details + parts/modules list (office). */
export function SystemForm({ siteId, v }: { siteId: string; v: SystemValues }) {
  const known = SYSTEM_TYPES.some((t) => t.value === v.system_type);
  const [type, setType] = useState(v.system_type ? (known ? v.system_type : "Other") : "");
  const [parts, setParts] = useState<SystemPart[]>(v.parts?.length ? v.parts : [blank()]);
  const meta = SYSTEM_TYPES.find((t) => t.value === type);
  const set = (i: number, k: keyof SystemPart, val: string) => setParts((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: k === "quantity" ? Number(val) : val } : p)));
  const move = (i: number, d: number) => setParts((ps) => { const a = [...ps]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; });

  return (
    <form action={saveSystem} className="card space-y-4">
      <input type="hidden" name="site_id" value={siteId} />
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <input type="hidden" name="parts_json" value={JSON.stringify(parts)} />

      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="label">System type</label>
          <select className="input" name="system_type" required value={type} onChange={(e) => setType(e.target.value)}>
            <option value="" disabled>Choose…</option>
            {SYSTEM_TYPES.map((t) => <option key={t.value} value={t.value}>{t.icon} {t.value}</option>)}
          </select>
          {type === "Other" && <input className="input mt-2" name="other_type" placeholder="What kind of system?" defaultValue={known ? "" : v.system_type ?? ""} />}
        </div>
        <div>
          <label className="label">Sub-type</label>
          <input className="input" name="sub_type" list="system-subtypes" defaultValue={v.sub_type ?? ""} placeholder={meta?.subTypes[0] ? `e.g. ${meta.subTypes.slice(0, 2).join(", ")}` : "e.g. IP"} />
          <datalist id="system-subtypes">{(meta?.subTypes ?? []).map((s) => <option key={s} value={s} />)}</datalist>
          {!!meta?.subTypes.length && <p className="mt-1 text-xs text-brand-mute">Tap to pick from the list, or type your own</p>}
        </div>
        <div><label className="label">Name (optional)</label><input className="input" name="name" defaultValue={v.name ?? ""} placeholder="e.g. Main block CCTV" /></div>
        <div><label className="label">Where (optional)</label><input className="input" name="location" defaultValue={v.location ?? ""} placeholder="e.g. Comms cupboard, ground floor" /></div>
        <div><label className="label">Installed</label><input className="input" type="date" name="installed_on" defaultValue={v.installed_on ?? ""} /></div>
        <div>
          <label className="label">Installed by</label>
          <input className="input" name="installed_by" list="installed-by" defaultValue={v.installed_by ?? ""} placeholder="FogoTech or another company" />
          <datalist id="installed-by"><option value="FogoTech" /><option value="Another installer" /><option value="Unknown" /></datalist>
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold">Parts / modules</span>
          <button type="button" onClick={() => setParts((p) => [...p, blank()])} className="text-sm font-semibold text-brand-green">+ Add part</button>
        </div>
        <datalist id="system-parts">{(meta?.parts ?? []).map((s) => <option key={s} value={s} />)}</datalist>
        <div className="space-y-2">
          {parts.map((p, i) => (
            <div key={i} className="rounded-xl border border-brand-line bg-brand-bg p-2.5">
              <div className="grid grid-cols-6 gap-2">
                <input className="input col-span-6 md:col-span-2" list="system-parts" placeholder="Part (e.g. NVR, camera)" value={p.part} onChange={(e) => set(i, "part", e.target.value)} />
                <input className="input col-span-3 md:col-span-1" placeholder="Make" value={p.make} onChange={(e) => set(i, "make", e.target.value)} />
                <input className="input col-span-3 md:col-span-2" placeholder="Model number" value={p.model} onChange={(e) => set(i, "model", e.target.value)} />
                <input className="input col-span-2 md:col-span-1" type="number" min={1} step="1" inputMode="numeric" aria-label="Quantity" value={p.quantity} onChange={(e) => set(i, "quantity", e.target.value)} />
                <input className="input col-span-4 md:col-span-6" placeholder="Notes (serial, firmware, IP address, location…)" value={p.notes} onChange={(e) => set(i, "notes", e.target.value)} />
              </div>
              <div className="mt-1 flex justify-end gap-3 text-xs">
                <button type="button" onClick={() => move(i, -1)} className="text-brand-mute" aria-label="Move up">↑</button>
                <button type="button" onClick={() => move(i, 1)} className="text-brand-mute" aria-label="Move down">↓</button>
                <button type="button" onClick={() => setParts((ps) => (ps.length > 1 ? ps.filter((_, j) => j !== i) : [blank()]))} className="text-red-700 underline">Remove</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <label className="label">Notes (wiring, set-up, anything useful)</label>
        <textarea className="input min-h-36 font-mono text-sm" name="notes" defaultValue={v.notes ?? ""} placeholder={"e.g. Lock on relay 1, 12V from PSU in loft\nCat6 from cabinet to door station – blue cable labelled D1"} />
      </div>
      <SubmitButton className="btn-primary">{v.id ? "Save" : "Add system"}</SubmitButton>
    </form>
  );
}
