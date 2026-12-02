"use server";

import { requireProfile } from "@/lib/auth";

export type TodaySite = {
  job_id: string; job_number: string; title: string; site_id: string; site_name: string;
  lat: number | null; lng: number | null; clocked_in: boolean; arrived_today: boolean;
};

const norm = (p: string | null) => (p ?? "").toUpperCase().replace(/\s+/g, "");

/** Where my visits are today. Sites get their position from the postcode the first time. */
export async function todaysSites(): Promise<TodaySite[]> {
  const { supabase, profile } = await requireProfile(["office", "engineer"]);
  if (profile.role === "office" && !profile.is_engineer) return [];
  const { data } = await supabase.rpc("my_sites_today");
  const rows = (data ?? []) as (TodaySite & { postcode: string | null; geo_postcode: string | null })[];
  for (const r of rows) {
    if (r.postcode && (r.lat == null || norm(r.geo_postcode) !== norm(r.postcode))) {
      try {
        const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(r.postcode.trim())}`, { cache: "no-store" });
        const j = await res.json();
        if (j?.result?.latitude) {
          r.lat = j.result.latitude; r.lng = j.result.longitude;
          await supabase.rpc("save_site_location", { p_site: r.site_id, p_lat: r.lat, p_lng: r.lng, p_postcode: r.postcode });
        }
      } catch { /* try again next time */ }
    }
  }
  return rows.map(({ postcode: _p, geo_postcode: _g, ...r }) => r);
}

export async function autoArrive(jobId: string) {
  const { supabase } = await requireProfile(["office", "engineer"]);
  const { data, error } = await supabase.rpc("visit_arrive", { p_job: jobId });
  return error ? { ok: false as const, error: error.message } : { ok: true as const, visitId: data as string };
}

export async function undoArrive(visitId: string) {
  const { supabase } = await requireProfile(["office", "engineer"]);
  const { error } = await supabase.rpc("visit_undo_arrive", { p_visit: visitId });
  return { ok: !error };
}

export async function autoLeave(jobId: string) {
  const { supabase } = await requireProfile(["office", "engineer"]);
  const { error } = await supabase.rpc("visit_leave", { p_job: jobId });
  return { ok: !error };
}
