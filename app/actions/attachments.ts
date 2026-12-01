"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";

type Doc = { invoiceId?: string | null; quoteId?: string | null };
const pagePath = (d: Doc) => (d.invoiceId ? `/office/invoices/${d.invoiceId}` : `/office/estimates/${d.quoteId}`);

/** Record a file already uploaded to the attachments bucket. */
export async function addAttachment(d: Doc, f: { path: string; filename: string; content_type: string; size_bytes: number }) {
  const { supabase } = await requireProfile(["office"]);
  const docId = d.invoiceId ?? d.quoteId;
  if (!docId || !f.path.startsWith(`${docId}/`)) return { ok: false, error: "Bad file" };
  const { error } = await supabase.from("document_attachments").insert({
    invoice_id: d.invoiceId ?? null, quote_id: d.quoteId ?? null, bucket: "attachments",
    path: f.path, filename: f.filename.slice(0, 150), content_type: f.content_type, size_bytes: f.size_bytes, source: "upload",
  });
  revalidatePath(pagePath(d));
  return { ok: !error, error: error?.message };
}

/** Attach a report PDF or photo that's already on the job. */
export async function addFromJob(d: Doc, kind: "report" | "photo", id: string) {
  const { supabase } = await requireProfile(["office"]);
  let row: { bucket: string; path: string; filename: string; content_type: string } | null = null;
  if (kind === "report") {
    const { data: r } = await supabase.from("job_reports").select("report_number, pdf_path").eq("id", id).maybeSingle();
    if (r?.pdf_path) row = { bucket: "job-reports", path: r.pdf_path, filename: `${r.report_number}.pdf`, content_type: "application/pdf" };
  } else {
    const { data: p } = await supabase.from("job_photos").select("storage_path, caption").eq("id", id).maybeSingle();
    if (p?.storage_path) row = { bucket: "job-photos", path: p.storage_path, filename: `${(p.caption || "Photo").replace(/[^\w .-]+/g, "").slice(0, 60) || "Photo"}.jpg`, content_type: "image/jpeg" };
  }
  if (!row) return { ok: false, error: "That file isn't available yet" };
  const { error } = await supabase.from("document_attachments").insert({ invoice_id: d.invoiceId ?? null, quote_id: d.quoteId ?? null, ...row, source: kind });
  revalidatePath(pagePath(d));
  return { ok: !error, error: error?.message };
}

export async function setAttachmentSend(d: Doc, id: string, on: boolean) {
  const { supabase } = await requireProfile(["office"]);
  await supabase.from("document_attachments").update({ send_with: on }).eq("id", id);
  revalidatePath(pagePath(d));
  return { ok: true };
}

export async function removeAttachment(d: Doc, id: string) {
  const { supabase } = await requireProfile(["office"]);
  const { data: a } = await supabase.from("document_attachments").select("bucket, path").eq("id", id).maybeSingle();
  await supabase.from("document_attachments").delete().eq("id", id);
  // only delete the file itself if it was uploaded just for this document
  if (a?.bucket === "attachments") {
    const { count } = await supabase.from("document_attachments").select("id", { count: "exact", head: true }).eq("path", a.path);
    if (!count) await supabase.storage.from("attachments").remove([a.path]);
  }
  revalidatePath(pagePath(d));
  return { ok: true };
}
