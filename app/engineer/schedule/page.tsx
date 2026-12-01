import { requireProfile } from "@/lib/auth";
import { Schedule } from "@/components/Schedule";

export default async function EngineerSchedule({ searchParams }: { searchParams: Promise<{ view?: string; date?: string }> }) {
  const { supabase, profile } = await requireProfile(["engineer"]);
  return <Schedule supabase={supabase} role="engineer" userId={profile.id} sp={await searchParams} />;
}
