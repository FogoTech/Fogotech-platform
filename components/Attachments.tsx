"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/image";
import { addAttachment, addFromJob, removeAttachment, setAttachmentSend } from "@/app/actions/attachments";
import { STALE_MESSAGE } from "@/lib/safe-action";

export type Att = { id: string; filename: string; size_bytes: number | null; content_type: string | null; send_with: boolean; url: string | null; source: string };
export type JobFile = { id: string; label: string; kind: "report" | "photo"; thumb?: string | null };

const kb = (n: number | null) => (!n ? "" : n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
const MAX_TOTAL = 25_000_000;
// never hang if the app was updated while this screen was open
const guard = <A extends unknown[]>(fn: (...a: A) => Promise<{ ok: boolean; error?: string }>) =>
  async (...a: A): Promise<{ ok: boolean; error?: string }> => {
    try { return await fn(...a); } catch { return { ok: false, error: STALE_MESSAGE }; }
  };

/** Files that go out with the invoice / estimate email. */
export function Attachments({ invoiceId, quoteId, items, jobFiles, docWord }: { invoiceId?: string; quoteId?: string; items: Att[]; jobFiles: JobFile[]; docWord: string }) {
  const doc = { invoiceId: invoiceId ?? null, quoteId: quoteId ?? null };
  const docId = (invoiceId ?? quoteId)!;
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [showJob, setShowJob] = useState(false);
  const total = items.filter((a) => a.send_with).reduce((t, a) => t + (a.size_bytes ?? 0), 0);
  const already = new Set(items.map((a) => a.filename));

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setErr("");
    const supabase = createClient();
    try {
      for (const file of Array.from(files)) {
        setBusy(`Uploading ${file.name}…`);
        const isImg = file.type.startsWith("image/");
        const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
        if (!isImg && !isPdf) { setErr(`${file.name}: only PDFs and photos can be attached`); continue; }
        const blob: Blob = isImg ? await shrinkImage(file, 2000).catch(() => file) : file;
        if (blob.size > 15_000_000) { setErr(`${file.name} is too big (max 15 MB)`); continue; }
        const base = file.name.replace(/\.[^.]+$/, "").replace(/[^\w .()-]+/g, "").trim().slice(0, 80) || "file";
        const filename = isImg ? `${base}.jpg` : `${base}.pdf`;
        const path = `${docId}/${crypto.randomUUID()}-${filename.replace(/\s+/g, "_")}`;
        const type = isImg ? "image/jpeg" : "application/pdf";
        const up = await supabase.storage.from("attachments").upload(path, blob, { contentType: type });
        if (up.error) throw new Error(up.error.message);
        const r = await guard(addAttachment)(doc, { path, filename, content_type: type, size_bytes: blob.size });
        if (!r.ok) throw new Error(r.error);
      }
    } catch (e) {
      setErr((e as Error).message || "Upload failed");
    } finally {
      setBusy(""); if (input.current) input.current.value = "";
      router.refresh();
    }
  };
  const run = async (label: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(label); setErr("");
    const r = await fn();
    if (!r.ok) setErr(r.error || "That didn't work");
    setBusy(""); router.refresh();
  };

  return (
    <div className="card mt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-semibold">Attachments</div>
          <p className="text-xs text-brand-mute">Sent with the {docWord} email (and reminders) – e.g. instructions, a report or photos.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {jobFiles.length > 0 && <button type="button" onClick={() => setShowJob((v) => !v)} className="btn-outline px-3 py-1.5 text-sm">From the job</button>}
          <label className={`btn-primary cursor-pointer px-3 py-1.5 text-sm ${busy ? "pointer-events-none opacity-60" : ""}`}>
            + Add attachment
            <input ref={input} type="file" multiple accept="application/pdf,image/*" className="sr-only" disabled={!!busy} onChange={(e) => upload(e.target.files)} />
          </label>
        </div>
      </div>

      {showJob && (
        <div className="rounded-lg border border-brand-line bg-brand-bg p-2">
          <div className="mb-1 text-xs font-semibold text-brand-mute">Reports and photos on this job – tap to attach</div>
          <div className="flex flex-wrap gap-2">
            {jobFiles.map((f) => (
              <button key={f.id} type="button" disabled={!!busy || already.has(f.label)} onClick={() => run("Attaching…", () => guard(addFromJob)(doc, f.kind, f.id))}
                className="flex items-center gap-2 rounded-lg border border-brand-line bg-white px-2 py-1.5 text-sm disabled:opacity-50">
                {f.thumb ? <img src={f.thumb} alt="" className="h-8 w-8 rounded object-cover" /> : <span>📄</span>}
                {f.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {items.length > 0 && (
        <ul className="divide-y divide-brand-line rounded-lg border border-brand-line">
          {items.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="text-lg">{a.content_type?.startsWith("image/") ? "🖼️" : "📄"}</span>
              <div className="min-w-0 flex-1">
                {a.url ? <a href={a.url} target="_blank" rel="noreferrer" className="block truncate font-medium text-brand-green underline">{a.filename}</a> : <span className="block truncate">{a.filename}</span>}
                <span className="text-xs text-brand-mute">{kb(a.size_bytes)}{a.source !== "upload" ? " · from the job" : ""}</span>
              </div>
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" checked={a.send_with} disabled={!!busy} onChange={(e) => run("Saving…", () => guard(setAttachmentSend)(doc, a.id, e.target.checked))} className="h-4 w-4 accent-brand-green" /> Send
              </label>
              <button type="button" disabled={!!busy} onClick={() => run("Removing…", () => guard(removeAttachment)(doc, a.id))} className="text-xs text-red-700 underline">Remove</button>
            </li>
          ))}
        </ul>
      )}
      {busy && <p className="text-sm text-brand-mute">{busy}</p>}
      {err && <p className="text-sm text-red-700">{err}</p>}
      {total > MAX_TOTAL && <p className="text-sm text-red-700">These add up to {kb(total)} – emails over 25 MB may not arrive. Untick or remove some.</p>}
    </div>
  );
}
