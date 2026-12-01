// Server side: attachments for a document, and the job's reports/photos that could be attached.
import type { createClient } from "@/lib/supabase/server";
import type { Att, JobFile } from "@/components/Attachments";

type DB = Awaited<ReturnType<typeof createClient>>;

export async function loadAttachments(supabase: DB, d: { invoiceId?: string; quoteId?: string }): Promise<Att[]> {
  let q = supabase.from("document_attachments").select("id, bucket, path, filename, size_bytes, content_type, send_with, source").order("created_at");
  q = d.invoiceId ? q.eq("invoice_id", d.invoiceId) : q.eq("quote_id", d.quoteId!);
  const { data } = await q;
  const rows = data ?? [];
  const urls = new Map<string, string>();
  for (const bucket of new Set(rows.map((r) => r.bucket))) {
    const paths = rows.filter((r) => r.bucket === bucket).map((r) => r.path);
    const { data: signed } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
    for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(`${bucket}/${s.path}`, s.signedUrl);
  }
  return rows.map((r) => ({
    id: r.id, filename: r.filename, size_bytes: r.size_bytes, content_type: r.content_type, send_with: r.send_with, source: r.source,
    url: urls.get(`${r.bucket}/${r.path}`) ?? null,
  }));
}

export async function jobFiles(supabase: DB, jobId: string | null | undefined): Promise<JobFile[]> {
  if (!jobId) return [];
  const [{ data: reports }, { data: photos }] = await Promise.all([
    supabase.from("job_reports").select("id, report_number, pdf_path").eq("job_id", jobId).not("pdf_path", "is", null).order("created_at"),
    supabase.from("job_photos").select("id, storage_path, caption").eq("job_id", jobId).order("created_at").limit(40),
  ]);
  const { data: thumbs } = photos?.length ? await supabase.storage.from("job-photos").createSignedUrls(photos.map((p) => p.storage_path), 3600) : { data: [] };
  return [
    ...(reports ?? []).map((r) => ({ id: r.id, kind: "report" as const, label: `${r.report_number}.pdf` })),
    ...(photos ?? []).map((p, i) => ({
      id: p.id, kind: "photo" as const, thumb: thumbs?.[i]?.signedUrl ?? null,
      label: `${(p.caption || "Photo").replace(/[^\w .-]+/g, "").slice(0, 60) || "Photo"}.jpg`,
    })),
  ];
}
