import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { Notice } from "@/components/ui";
import { SystemForm } from "@/components/SystemForm";

export default async function NewSystem({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; type?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const { data: site } = await supabase.from("sites").select("id, name").eq("id", id).maybeSingle();
  if (!site) notFound();
  return (
    <>
      <Link href={`/office/sites/${id}`} className="mb-2 inline-block text-sm text-brand-green hover:underline">← {site.name}</Link>
      <h1 className="mb-4 text-2xl font-bold text-brand-green-dark">Add a system</h1>
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      <div className="max-w-3xl">
        <SystemForm siteId={id} v={{ system_type: sp.type }} />
        <p className="mt-3 text-sm text-brand-mute">You can add photos of the devices and manuals once it&apos;s saved.</p>
      </div>
    </>
  );
}
