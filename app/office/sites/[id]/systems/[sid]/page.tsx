import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { SystemForm } from "@/components/SystemForm";
import { SystemFiles } from "@/components/SystemFiles";
import { SubmitButton } from "@/components/SubmitButton";
import { deleteSystem } from "@/app/actions/systems";
import { loadSystemFiles } from "@/lib/site-systems";
import { systemIcon } from "@/lib/systems";

export default async function EditSystem({ params, searchParams }: { params: Promise<{ id: string; sid: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { id, sid } = await params;
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const [{ data: s }, { data: site }] = await Promise.all([
    supabase.from("site_systems").select("*, site_system_parts(part, make, model, quantity, notes, sort_order)").eq("id", sid).eq("site_id", id).maybeSingle(),
    supabase.from("sites").select("id, name, customers(name)").eq("id", id).maybeSingle(),
  ]);
  if (!s || !site) notFound();
  const files = await loadSystemFiles(supabase, sid);
  const parts = [...(s.site_system_parts ?? [])].sort((a, b) => a.sort_order - b.sort_order)
    .map((p) => ({ part: p.part ?? "", make: p.make ?? "", model: p.model ?? "", quantity: Number(p.quantity), notes: p.notes ?? "" }));
  return (
    <>
      <Link href={`/office/sites/${id}`} className="mb-2 inline-block text-sm text-brand-green hover:underline">← {site.name}</Link>
      <h1 className="mb-1 text-2xl font-bold text-brand-green-dark">{systemIcon(s.system_type)} {s.name || s.system_type}</h1>
      <p className="mb-4 text-sm text-brand-mute">{(site.customers as unknown as { name: string } | null)?.name} · {site.name}</p>
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      {sp.saved && <Notice tone="success">Saved.</Notice>}
      <div className="max-w-3xl space-y-4">
        <SystemFiles systemId={sid} files={files} canEdit />
        <SystemForm siteId={id} v={{ ...s, parts }} />
        <form action={deleteSystem} className="pt-2">
          <input type="hidden" name="id" value={sid} /><input type="hidden" name="site_id" value={id} />
          <label className="mr-2 text-sm"><input type="checkbox" required className="mr-1" />Yes, delete this system and its photos and manuals</label>
          <SubmitButton className="text-sm text-red-700 underline" pendingText="Deleting…">Delete</SubmitButton>
        </form>
      </div>
    </>
  );
}
