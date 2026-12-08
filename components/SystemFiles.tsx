"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { shrinkImage } from "@/lib/image";
import { addSystemFile, removeSystemFile } from "@/app/actions/systems";
import { STALE_MESSAGE } from "@/lib/safe-action";

export type SysFile = { id: string; kind: "photo" | "manual"; filename: string; url: string | null; content_type: string | null; size_bytes: number | null; caption: string | null };

const size = (n: number | null) => (!n ? "" : n > 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);

/** Device photos and manuals for a system (office can add/remove). */
export function SystemFiles({ systemId, files, canEdit }: { systemId: string; files: SysFile[]; canEdit: boolean }) {
  const router = useRouter();
  const photoInput = useRef<HTMLInputElement>(null);
  const manualInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const photos = files.filter((f) => f.kind === "photo");
  const manuals = files.filter((f) => f.kind === "manual");

  const upload = async (list: FileList | null, kind: "photo" | "manual") => {
    if (!list?.length) return;
    setErr("");
    const supabase = createClient();
    try {
      for (const file of Array.from(list)) {
        setBusy(`Uploading ${file.name}…`);
        const isImg = file.type.startsWith("image/");
        const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
        if (!isImg && !isPdf) { setErr(`${file.name}: only PDFs and photos`); continue; }
        const blob: Blob = isImg ? await shrinkImage(file, kind === "photo" ? 1800 : 2400).catch(() => file) : file;
        if (blob.size > 20_000_000) { setErr(`${file.name} is too big (max 20 MB)`); continue; }
        const base = file.name.replace(/\.[^.]+$/, "").replace(/[^\w .()-]+/g, "").trim().slice(0, 80) || (kind === "photo" ? "Photo" : "Manual");
        const filename = isImg ? `${base}.jpg` : `${base}.pdf`;
        const path = `${systemId}/${crypto.randomUUID()}-${filename.replace(/\s+/g, "_")}`;
        const type = isImg ? "image/jpeg" : "application/pdf";
        const up = await supabase.storage.from("site-systems").upload(path, blob, { contentType: type });
        if (up.error) throw new Error(up.error.message);
        const r = await addSystemFile(systemId, { kind, path, filename, content_type: type, size_bytes: blob.size }).catch(() => ({ ok: false, error: STALE_MESSAGE }));
        if (!r.ok) throw new Error(r.error);
      }
    } catch (e) {
      setErr((e as Error).message || "Upload failed");
    } finally {
      setBusy("");
      if (photoInput.current) photoInput.current.value = "";
      if (manualInput.current) manualInput.current.value = "";
      router.refresh();
    }
  };
  const remove = async (id: string) => {
    setBusy("Removing…");
    await removeSystemFile(id).catch(() => setErr(STALE_MESSAGE));
    setBusy(""); router.refresh();
  };

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold">Photos of the devices ({photos.length})</span>
          {canEdit && (
            <label className={`btn-primary cursor-pointer px-3 py-1.5 text-sm ${busy ? "pointer-events-none opacity-60" : ""}`}>
              + Add photos
              <input ref={photoInput} type="file" accept="image/*" multiple className="sr-only" disabled={!!busy} onChange={(e) => upload(e.target.files, "photo")} />
            </label>
          )}
        </div>
        {photos.length ? (
          <div className="grid grid-cols-3 gap-2 md:grid-cols-5">
            {photos.map((p) => (
              <div key={p.id} className="relative">
                <a href={p.url ?? "#"} target="_blank" rel="noreferrer">
                  {p.url ? <img src={p.url} alt={p.caption ?? p.filename} className="aspect-square w-full rounded-lg object-cover ring-1 ring-brand-line" /> : <div className="aspect-square rounded-lg bg-brand-bg" />}
                </a>
                {canEdit && <button type="button" disabled={!!busy} onClick={() => remove(p.id)} aria-label="Remove photo" className="absolute right-1 top-1 rounded-full bg-white/90 px-1.5 text-sm text-red-700 shadow">×</button>}
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-brand-mute">No photos yet.</p>}
      </div>

      <div className="card">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold">Manuals &amp; documents ({manuals.length})</span>
          {canEdit && (
            <label className={`btn-primary cursor-pointer px-3 py-1.5 text-sm ${busy ? "pointer-events-none opacity-60" : ""}`}>
              + Add manual
              <input ref={manualInput} type="file" accept="application/pdf,image/*" multiple className="sr-only" disabled={!!busy} onChange={(e) => upload(e.target.files, "manual")} />
            </label>
          )}
        </div>
        {manuals.length ? (
          <ul className="divide-y divide-brand-line rounded-lg border border-brand-line">
            {manuals.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="text-lg">{m.content_type?.startsWith("image/") ? "🖼️" : "📄"}</span>
                <div className="min-w-0 flex-1">
                  {m.url ? <a href={m.url} target="_blank" rel="noreferrer" className="block truncate font-medium text-brand-green underline">{m.filename}</a> : m.filename}
                  <span className="text-xs text-brand-mute">{size(m.size_bytes)}</span>
                </div>
                {canEdit && <button type="button" disabled={!!busy} onClick={() => remove(m.id)} className="text-xs text-red-700 underline">Remove</button>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-brand-mute">No manuals yet. Add PDFs or photos of the instructions.</p>}
      </div>
      {busy && <p className="text-sm text-brand-mute">{busy}</p>}
      {err && <p className="text-sm text-red-700">{err}</p>}
    </div>
  );
}
