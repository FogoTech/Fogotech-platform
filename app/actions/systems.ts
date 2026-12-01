"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import type { SystemPart } from "@/lib/systems";

const enc = encodeURIComponent;

/** Add or update a system on a site, with its parts. */
export async function saveSystem(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const get = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const id = get("id");
  const siteId = get("site_id")!;
  const back = id ? `/office/sites/${siteId}/systems/${id}` : `/office/sites/${siteId}/systems/new`;
  const system_type = get("system_type") === "Other" ? get("other_type") ?? "Other" : get("system_type");
  if (!system_type) redirect(`${back}?error=${enc("Choose the system type")}`);
  const row = {
    site_id: siteId, system_type, sub_type: get("sub_type"), name: get("name"), location: get("location"),
    installed_on: get("installed_on"), installed_by: get("installed_by"), notes: get("notes"),
  };
  const res = id
    ? await supabase.from("site_systems").update(row).eq("id", id).select("id").single()
    : await supabase.from("site_systems").insert(row).select("id").single();
  if (res.error) redirect(`${back}?error=${enc(res.error.message)}`);
  const sid = res.data!.id;

  let parts: SystemPart[] = [];
  try { parts = JSON.parse(String(formData.get("parts_json") ?? "[]")); } catch { parts = []; }
  parts = parts.filter((p) => (p.part || p.make || p.model || p.notes)?.toString().trim());
  await supabase.from("site_system_parts").delete().eq("system_id", sid);
  if (parts.length) {
    const ins = await supabase.from("site_system_parts").insert(parts.map((p, i) => ({
      system_id: sid, part: p.part?.trim() || null, make: p.make?.trim() || null, model: p.model?.trim() || null,
      quantity: Number(p.quantity) > 0 ? Number(p.quantity) : 1, notes: p.notes?.trim() || null, sort_order: i,
    })));
    if (ins.error) redirect(`/office/sites/${siteId}/systems/${sid}?error=${enc(ins.error.message)}`);
  }
  redirect(`/office/sites/${siteId}/systems/${sid}?saved=1`);
}

export async function deleteSystem(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const siteId = String(formData.get("site_id"));
  const { data: files } = await supabase.from("site_system_files").select("path").eq("system_id", id);
  if (files?.length) await supabase.storage.from("site-systems").remove(files.map((f) => f.path));
  await supabase.from("site_systems").delete().eq("id", id);
  redirect(`/office/sites/${siteId}?system_deleted=1`);
}

export async function addSystemFile(systemId: string, f: { kind: "photo" | "manual"; path: string; filename: string; content_type: string; size_bytes: number }) {
  const { supabase } = await requireProfile(["office"]);
  if (!f.path.startsWith(`${systemId}/`)) return { ok: false, error: "Bad file" };
  const { data: s } = await supabase.from("site_systems").select("site_id").eq("id", systemId).single();
  const { error } = await supabase.from("site_system_files").insert({ system_id: systemId, ...f, filename: f.filename.slice(0, 150) });
  if (s) revalidatePath(`/office/sites/${s.site_id}/systems/${systemId}`);
  return { ok: !error, error: error?.message };
}

export async function removeSystemFile(id: string) {
  const { supabase } = await requireProfile(["office"]);
  const { data: f } = await supabase.from("site_system_files").select("path, system_id, site_systems(site_id)").eq("id", id).maybeSingle();
  await supabase.from("site_system_files").delete().eq("id", id);
  if (f?.path) await supabase.storage.from("site-systems").remove([f.path]);
  const siteId = (f?.site_systems as unknown as { site_id: string } | null)?.site_id;
  if (f && siteId) revalidatePath(`/office/sites/${siteId}/systems/${f.system_id}`);
  return { ok: true };
}

export async function setFileCaption(id: string, caption: string) {
  const { supabase } = await requireProfile(["office"]);
  await supabase.from("site_system_files").update({ caption: caption.trim().slice(0, 200) || null }).eq("id", id);
  return { ok: true };
}
