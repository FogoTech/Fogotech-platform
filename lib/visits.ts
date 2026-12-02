// Visits to a job (first visit, return visits) and time on site.
import type { createClient } from "@/lib/supabase/server";

type DB = Awaited<ReturnType<typeof createClient>>;
export type Visit = {
  id: string; engineer_id: string | null; engineer_name: string | null;
  scheduled_start: string | null; scheduled_end: string | null;
  arrived_at: string | null; left_at: string | null; notes: string | null; created_at: string;
};

export async function loadVisits(supabase: DB, jobId: string): Promise<Visit[]> {
  const { data } = await supabase.from("job_visits")
    .select("id, engineer_id, scheduled_start, scheduled_end, arrived_at, left_at, notes, created_at, engineer:profiles!job_visits_engineer_id_fkey(full_name, email)")
    .eq("job_id", jobId);
  const key = (v: { scheduled_start: string | null; arrived_at: string | null; created_at: string }) => v.scheduled_start ?? v.arrived_at ?? v.created_at;
  return (data ?? []).map((v) => {
    const e = v.engineer as unknown as { full_name: string | null; email: string | null } | null;
    return { ...v, engineer: undefined, engineer_name: e ? e.full_name || e.email : null } as Visit;
  }).sort((a, b) => key(a).localeCompare(key(b)));
}

/** Minutes on site for a visit (an open visit counts up to now). */
export function minutesOnSite(v: Pick<Visit, "arrived_at" | "left_at">, now = Date.now()) {
  if (!v.arrived_at) return 0;
  const end = v.left_at ? new Date(v.left_at).getTime() : now;
  return Math.max(0, Math.round((end - new Date(v.arrived_at).getTime()) / 60_000));
}

export function duration(mins: number) {
  const h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h}h${m ? ` ${String(m).padStart(2, "0")}m` : ""}` : `${m}m`;
}

/** Job ids where this person has a visit (for "my jobs" lists). */
export async function myVisitJobIds(supabase: DB, userId: string) {
  const { data } = await supabase.from("job_visits").select("job_id").eq("engineer_id", userId);
  return Array.from(new Set((data ?? []).map((v) => v.job_id as string)));
}
