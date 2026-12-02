import { myVisitJobIds } from "@/lib/visits";
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { JobTable, PageHeader, StatCard, JOB_SELECT, type JobRow } from "@/components/ui";
import { JOB_STATUSES } from "@/lib/labels";

const TABS = [
  { key: "awaiting", label: "Awaiting scheduling", statuses: ["new", "awaiting_schedule"] },
  { key: "scheduled", label: "Scheduled", statuses: ["scheduled"] },
  { key: "progress", label: "In progress / on hold", statuses: ["in_progress", "awaiting_parts", "on_hold"] },
  { key: "completed", label: "Completed", statuses: ["completed"] },
  { key: "all", label: "All", statuses: JOB_STATUSES.map((s) => s.value as string) },
];

export default async function OfficeDashboard({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab = "awaiting" } = await searchParams;
  const { supabase, profile } = await requireProfile(["office"]);
  const { count: loginRequests } = await supabase.from("credential_access_requests").select("id", { count: "exact", head: true }).eq("status", "pending");
  const { count: newEnquiries } = await supabase.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  const { data: dueEnquiries } = await supabase.from("enquiries").select("follow_up_on")
    .in("status", ["new", "contacted"]).lte("follow_up_on", today);
  const overdue = (dueEnquiries ?? []).filter((e) => e.follow_up_on! < today).length;
  const dueToday = (dueEnquiries ?? []).length - overdue;
  const { data } = await supabase.from("jobs").select(JOB_SELECT).order("created_at", { ascending: false }).limit(500);
  const jobs = (data ?? []) as unknown as JobRow[];
  const myVisits = profile.is_engineer ? await myVisitJobIds(supabase, profile.id) : [];
  const count = (statuses: string[]) => jobs.filter((j) => statuses.includes(j.status)).length;
  const current = TABS.find((t) => t.key === tab) ?? TABS[0];
  const list = jobs
    .filter((j) => current.statuses.includes(j.status))
    .sort((a, b) => (current.key === "scheduled" ? (a.scheduled_start ?? "").localeCompare(b.scheduled_start ?? "") : 0));

  return (
    <>
      <PageHeader title="Office dashboard" action={<Link href="/office/jobs/new" className="btn-gold">+ New job</Link>} />
      {!!loginRequests && (
        <Link href="/office/login-requests" className="mb-4 block rounded-lg border border-brand-gold/50 bg-brand-gold-light px-4 py-3 text-sm font-medium text-brand-green-dark">
          🔐 {loginRequests} engineer login {loginRequests === 1 ? "request" : "requests"} waiting — review
        </Link>
      )}
      {!!newEnquiries && (
        <Link href="/office/enquiries" className="mb-4 block rounded-lg border border-brand-gold/50 bg-brand-gold-light px-4 py-3 text-sm font-medium text-brand-green-dark">
          📩 {newEnquiries} new website {newEnquiries === 1 ? "enquiry" : "enquiries"} — view
        </Link>
      )}
      {(overdue > 0 || dueToday > 0) && (
        <Link href="/office/enquiries?due=1" className={`mb-4 block rounded-lg border px-4 py-3 text-sm font-medium ${overdue ? "border-red-300 bg-red-50 text-red-800" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
          📅 Follow-ups: {overdue > 0 && `${overdue} overdue`}{overdue > 0 && dueToday > 0 && " · "}{dueToday > 0 && `${dueToday} due today`} — view
        </Link>
      )}
      {profile.is_engineer && (() => {
        const mine = jobs.filter((j) => ((j as unknown as { assigned_to?: string }).assigned_to === profile.id || myVisits.includes(j.id)) && !["completed", "invoiced", "cancelled"].includes(j.status))
          .sort((a, b) => (a.scheduled_start ?? "9").localeCompare(b.scheduled_start ?? "9"));
        return (
          <div className="card mb-4">
            <div className="mb-2 flex items-center justify-between"><span className="font-semibold">My jobs</span>
              <Link href={`/office/schedule?who=${profile.id}`} className="text-sm text-brand-green">My schedule ›</Link></div>
            {mine.length ? (
              <ul className="divide-y divide-brand-line text-sm">
                {mine.slice(0, 8).map((j) => (
                  <li key={j.id}><Link href={`/office/jobs/${j.id}`} className="flex justify-between gap-2 py-2 hover:text-brand-green">
                    <span className="min-w-0 truncate"><span className="text-brand-mute">{j.job_number}</span> {j.title}</span>
                    <span className="shrink-0 text-brand-mute">{j.scheduled_start ? new Date(j.scheduled_start).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }) : "Not booked"}</span>
                  </Link></li>
                ))}
              </ul>
            ) : <p className="text-sm text-brand-mute">Nothing assigned to you right now.</p>}
          </div>
        );
      })()}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Awaiting scheduling" value={count(TABS[0].statuses)} href="/office?tab=awaiting" />
        <StatCard label="Scheduled" value={count(TABS[1].statuses)} href="/office?tab=scheduled" />
        <StatCard label="In progress / on hold" value={count(TABS[2].statuses)} href="/office?tab=progress" />
        <StatCard label="Completed (to invoice)" value={count(TABS[3].statuses)} href="/office?tab=completed" />
      </div>
      <div className="mb-3 mt-8 flex gap-2 overflow-x-auto">
        {TABS.map((t) => (
          <Link key={t.key} href={`/office?tab=${t.key}`}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${t.key === current.key ? "bg-brand-green text-white" : "bg-white border border-brand-line text-stone-700"}`}>
            {t.label}
          </Link>
        ))}
      </div>
      <JobTable jobs={list} hrefBase="/office/jobs" showCustomer showAssignee />
    </>
  );
}
