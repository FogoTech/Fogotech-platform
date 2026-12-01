import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { SystemDetails } from "@/components/SystemList";
import { SystemFiles } from "@/components/SystemFiles";
import { loadSystemFiles, loadSystems } from "@/lib/site-systems";

export default async function ViewSystem({ params, searchParams }: { params: Promise<{ sid: string }>; searchParams: Promise<{ job?: string }> }) {
  const { sid } = await params;
  const sp = await searchParams;
  const { supabase } = await requireProfile(["engineer"]);
  const { data: row } = await supabase.from("site_systems").select("site_id, sites(name)").eq("id", sid).maybeSingle();
  if (!row) notFound();
  const s = (await loadSystems(supabase, row.site_id)).find((x) => x.id === sid);
  if (!s) notFound();
  const files = await loadSystemFiles(supabase, sid);
  return (
    <>
      <a href={sp.job ? `/engineer/jobs/${sp.job}` : "/engineer"} className="mb-2 inline-block text-sm text-brand-green hover:underline">← {sp.job ? "Back to the job" : "My jobs"}</a>
      <p className="mb-3 text-sm text-brand-mute">{(row.sites as unknown as { name: string } | null)?.name}</p>
      <div className="max-w-3xl space-y-4">
        <SystemDetails s={s} />
        <SystemFiles systemId={sid} files={files} canEdit={false} />
      </div>
    </>
  );
}
