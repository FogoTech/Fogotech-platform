"use server";

import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { londonLocalToIso } from "@/lib/time";
import { addDays } from "@/lib/schedule";

const enc = encodeURIComponent;

/** Add or update a calendar entry (office). */
export async function saveEvent(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const get = (k: string) => String(formData.get(k) ?? "").trim();
  const id = get("id") || null;
  const back = id ? `/office/schedule/events/${id}` : `/office/schedule/new?date=${get("date")}`;
  const title = get("title");
  const date = get("date");
  const endDate = get("end_date") || date;
  const allDay = formData.get("all_day") === "on";
  const sep = back.includes("?") ? "&" : "?";
  if (!title) redirect(`${back}${sep}error=${enc("Give it a title")}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) redirect(`${back}${sep}error=${enc("Choose a date")}`);

  let starts_at: string, ends_at: string | null;
  if (allDay) {
    starts_at = londonLocalToIso(`${date}T00:00`)!;
    ends_at = londonLocalToIso(`${addDays(endDate < date ? date : endDate, 1)}T00:00`);
  } else {
    starts_at = londonLocalToIso(`${date}T${get("start_time") || "09:00"}`)!;
    ends_at = get("end_time") ? londonLocalToIso(`${endDate < date ? date : endDate}T${get("end_time")}`) : null;
    if (ends_at && ends_at <= starts_at) ends_at = null;
  }
  const who = get("who");
  const row = {
    title, notes: get("notes") || null, starts_at, ends_at, all_day: allDay,
    assigned_to: who && who !== "everyone" && who !== "office" ? who : null, everyone: who === "everyone",
  };
  const res = id
    ? await supabase.from("calendar_events").update(row).eq("id", id).select("id").single()
    : await supabase.from("calendar_events").insert(row).select("id").single();
  if (res.error) redirect(`${back}${sep}error=${enc(res.error.message)}`);
  redirect(`/office/schedule?date=${date}`);
}

export async function deleteEvent(formData: FormData) {
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id"));
  const { data } = await supabase.from("calendar_events").select("starts_at").eq("id", id).maybeSingle();
  await supabase.from("calendar_events").delete().eq("id", id);
  redirect(`/office/schedule${data ? `?date=${new Date(data.starts_at).toLocaleDateString("en-CA", { timeZone: "Europe/London" })}` : ""}`);
}
