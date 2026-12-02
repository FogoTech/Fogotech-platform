"use server";

import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { londonLocalToIso } from "@/lib/time";

const enc = encodeURIComponent;
const get = (f: FormData, k: string) => String(f.get(k) ?? "").trim() || null;
const jobUrl = (role: string, jobId: string, q = "") => `/${role === "office" ? "office" : "engineer"}/jobs/${jobId}${q ? `?${q}` : ""}#visits`;

/** Office books a visit (first visit or a return visit). */
export async function bookVisit(f: FormData) {
  const { supabase, profile } = await requireProfile(["office"]);
  const jobId = String(f.get("job_id"));
  const engineer = get(f, "engineer_id");
  const start = londonLocalToIso(get(f, "start"));
  let end = londonLocalToIso(get(f, "end"));
  if (!start) redirect(jobUrl("office", jobId, `error=${enc("Choose when the visit is.")}`));
  if (!end || end <= start!) end = new Date(new Date(start!).getTime() + 2 * 3600_000).toISOString();

  if (engineer && !f.get("confirm_overlap")) {
    const { data: clashes } = await supabase.from("job_visits")
      .select("id, jobs!inner(id, job_number, title, status)")
      .eq("engineer_id", engineer).lt("scheduled_start", end!).gt("scheduled_end", start!)
      .not("jobs.status", "in", "(cancelled,completed,invoiced)");
    if (clashes?.length) {
      const names = clashes.map((c) => { const j = c.jobs as unknown as { job_number: string; title: string }; return `${j.job_number} ${j.title}`; });
      const q = new URLSearchParams({ overlap: names.join("; "), vs: get(f, "start") ?? "", ve: get(f, "end") ?? "", va: engineer });
      redirect(jobUrl("office", jobId, q.toString()));
    }
  }

  const { error } = await supabase.from("job_visits").insert({ job_id: jobId, engineer_id: engineer, scheduled_start: start, scheduled_end: end, created_by: profile.id });
  if (error) redirect(jobUrl("office", jobId, `error=${enc(error.message)}`));
  const { data: job } = await supabase.from("jobs").select("assigned_to, status").eq("id", jobId).single();
  const patch: Record<string, unknown> = {};
  if (job && !job.assigned_to && engineer) patch.assigned_to = engineer;
  if (job && ["new", "awaiting_schedule"].includes(job.status) && (engineer || job.assigned_to)) patch.status = "scheduled";
  if (Object.keys(patch).length) await supabase.from("jobs").update(patch).eq("id", jobId);
  redirect(jobUrl("office", jobId, "visit=booked"));
}

/** Office edits any part of a visit. */
export async function updateVisit(f: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const id = String(f.get("id"));
  const jobId = String(f.get("job_id"));
  const start = londonLocalToIso(get(f, "start"));
  let end = londonLocalToIso(get(f, "end"));
  if (start && (!end || end <= start)) end = new Date(new Date(start).getTime() + 2 * 3600_000).toISOString();
  const arrived = londonLocalToIso(get(f, "arrived"));
  const left = londonLocalToIso(get(f, "left"));
  if (arrived && left && left < arrived) redirect(jobUrl("office", jobId, `error=${enc("The leaving time is before the arrival time.")}`));
  if (left && !arrived) redirect(jobUrl("office", jobId, `error=${enc("Add the arrival time too.")}`));
  if (!start && !arrived) redirect(jobUrl("office", jobId, `error=${enc("A visit needs a booked time or an arrival time.")}`));
  const { error } = await supabase.from("job_visits").update({
    engineer_id: get(f, "engineer_id"), scheduled_start: start, scheduled_end: start ? end : null,
    arrived_at: arrived, left_at: left, notes: get(f, "notes"),
  }).eq("id", id);
  if (error) redirect(jobUrl("office", jobId, `error=${enc(error.message)}`));
  redirect(jobUrl("office", jobId, "visit=saved"));
}

export async function deleteVisit(f: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const jobId = String(f.get("job_id"));
  await supabase.from("job_visits").delete().eq("id", String(f.get("id")));
  redirect(jobUrl("office", jobId, "visit=deleted"));
}

/** "Arrived" button. */
export async function arriveOnSite(f: FormData) {
  const { supabase, profile } = await requireProfile(["office", "engineer"]);
  const jobId = String(f.get("job_id"));
  const { error } = await supabase.rpc("visit_arrive", { p_job: jobId });
  redirect(jobUrl(profile.role, jobId, error ? `error=${enc(error.message)}` : "visit=arrived"));
}

/** "Leaving" button. */
export async function leaveSite(f: FormData) {
  const { supabase, profile } = await requireProfile(["office", "engineer"]);
  const jobId = String(f.get("job_id"));
  const { error } = await supabase.rpc("visit_leave", { p_job: jobId });
  redirect(jobUrl(profile.role, jobId, error ? `error=${enc(error.message)}` : "visit=left"));
}

/** Engineer corrects / types in the times of their own visit. */
export async function saveMyTime(f: FormData) {
  const { supabase, profile } = await requireProfile(["office", "engineer"]);
  const jobId = String(f.get("job_id"));
  const arrived = londonLocalToIso(get(f, "arrived"));
  const left = londonLocalToIso(get(f, "left"));
  if (left && !arrived) redirect(jobUrl(profile.role, jobId, `error=${enc("Add the arrival time too.")}`));
  const { error } = await supabase.rpc("visit_save_time", { p_visit: String(f.get("id")), p_arrived: arrived, p_left: left, p_notes: get(f, "notes") ?? "" });
  redirect(jobUrl(profile.role, jobId, error ? `error=${enc(error.message)}` : "visit=saved"));
}

/** Time typed in afterwards, for a visit that wasn't booked or wasn't clocked. */
export async function addTimeByHand(f: FormData) {
  const { supabase, profile } = await requireProfile(["office", "engineer"]);
  const jobId = String(f.get("job_id"));
  const arrived = londonLocalToIso(get(f, "arrived"));
  const left = londonLocalToIso(get(f, "left"));
  if (!arrived) redirect(jobUrl(profile.role, jobId, `error=${enc("Please enter the arrival time.")}`));
  if (left && left < arrived!) redirect(jobUrl(profile.role, jobId, `error=${enc("The leaving time is before the arrival time.")}`));
  const engineer = profile.role === "office" ? get(f, "engineer_id") : null;
  const { error } = engineer && engineer !== profile.id
    ? await supabase.from("job_visits").insert({ job_id: jobId, engineer_id: engineer, arrived_at: arrived, left_at: left, notes: get(f, "notes"), created_by: profile.id })
    : await supabase.rpc("visit_add_time", { p_job: jobId, p_arrived: arrived, p_left: left, p_notes: get(f, "notes") ?? "" });
  redirect(jobUrl(profile.role, jobId, error ? `error=${enc(error.message)}` : "visit=added"));
}
