import { requireProfile } from "@/lib/auth";
import { Schedule } from "@/components/Schedule";

export default async function OfficeSchedule({ searchParams }: { searchParams: Promise<{ view?: string; date?: string; who?: string }> }) {
  const { supabase, profile } = await requireProfile(["office"]);
  return <Schedule supabase={supabase} role="office" userId={profile.id} sp={await searchParams} />;
}
