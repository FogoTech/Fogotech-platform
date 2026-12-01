// Loading systems for a site (server side).
import type { createClient } from "@/lib/supabase/server";
import type { SysFile } from "@/components/SystemFiles";

type DB = Awaited<ReturnType<typeof createClient>>;
export type SystemRow = {
  id: string; system_type: string; sub_type: string | null; name: string | null; location: string | null;
  installed_on: string | null; installed_by: string | null; notes: string | null;
  parts: { part: string | null; make: string | null; model: string | null; quantity: number; notes: string | null; sort_order: number }[];
  photos: number; manuals: number; thumb: string | null;
};

export async function loadSystems(supabase: DB, siteId: string | null | undefined): Promise<SystemRow[]> {
  if (!siteId) return [];
  const { data } = await supabase.from("site_systems")
    .select("id, system_type, sub_type, name, location, installed_on, installed_by, notes, site_system_parts(part, make, model, quantity, notes, sort_order), site_system_files(kind, path, created_at)")
    .eq("site_id", siteId).order("created_at");
  const rows = data ?? [];
  const firstPhotos = rows.map((r) => (r.site_system_files ?? []).filter((f) => f.kind === "photo").sort((a, b) => a.created_at.localeCompare(b.created_at))[0]?.path).filter(Boolean) as string[];
  const { data: signed } = firstPhotos.length ? await supabase.storage.from("site-systems").createSignedUrls(firstPhotos, 3600) : { data: [] };
  const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  return rows.map((r) => {
    const files = r.site_system_files ?? [];
    const first = files.filter((f) => f.kind === "photo").sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    return {
      id: r.id, system_type: r.system_type, sub_type: r.sub_type, name: r.name, location: r.location, installed_on: r.installed_on,
      installed_by: r.installed_by, notes: r.notes,
      parts: [...(r.site_system_parts ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((p) => ({ ...p, quantity: Number(p.quantity) })),
      photos: files.filter((f) => f.kind === "photo").length, manuals: files.filter((f) => f.kind === "manual").length,
      thumb: first ? url.get(first.path) ?? null : null,
    };
  });
}

export async function loadSystemFiles(supabase: DB, systemId: string): Promise<SysFile[]> {
  const { data } = await supabase.from("site_system_files").select("id, kind, path, filename, content_type, size_bytes, caption").eq("system_id", systemId).order("created_at");
  const rows = data ?? [];
  const { data: signed } = rows.length ? await supabase.storage.from("site-systems").createSignedUrls(rows.map((r) => r.path), 3600) : { data: [] };
  return rows.map((r, i) => ({ id: r.id, kind: r.kind as "photo" | "manual", filename: r.filename, content_type: r.content_type, size_bytes: r.size_bytes, caption: r.caption, url: signed?.[i]?.signedUrl ?? null }));
}
