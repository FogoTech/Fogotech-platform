import Link from "next/link";
import { cookies } from "next/headers";
import { Logo } from "@/components/Logo";
import { NavLinks, type NavItem } from "@/components/NavLinks";
import { MobileNav, type Tab } from "@/components/MobileNav";
import { AppRuntime } from "@/components/AppRuntime";
import { AutoClock } from "@/components/AutoClock";
import { LOCK_COOKIE } from "@/lib/applock";
import type { Profile } from "@/lib/auth";

const NAV: Record<Profile["role"], NavItem[]> = {
  customer: [
    { href: "/customer", label: "Dashboard", icon: "🏠" },
    { href: "/customer/new-job", label: "Log a job", icon: "➕" },
    { href: "/customer/sites", label: "Sites", icon: "📍" },
    { href: "/customer/logins", label: "Logins", icon: "🔑" },
    { href: "/customer/documents", label: "Forms & certificates", icon: "📄", soon: true },
  ],
  office: [
    { href: "/office", label: "Dashboard", icon: "🏠" },
    { href: "/office/schedule", label: "Schedule", icon: "📅" },
    { href: "/office/jobs/new", label: "New job", icon: "➕" },
    { href: "/office/enquiries", label: "Enquiries", icon: "📩" },
    { href: "/office/customers", label: "Customers", icon: "👥" },
    { href: "/office/reports", label: "Reports & certificates", icon: "📋" },
    { href: "/office/estimates", label: "Estimates", icon: "📝" },
    { href: "/office/invoices", label: "Invoices", icon: "💷" },
    { href: "/office/price-list", label: "Price list", icon: "🏷️" },
    { href: "/office/login-requests", label: "Login access requests", icon: "🔐" },
    { href: "/office/archive", label: "Archive (Tradify)", icon: "🗄️" },
    { href: "/office/users", label: "Users & portal accounts", icon: "👤" },
    { href: "/office/gallery", label: "Website gallery", icon: "🖼️" },
    { href: "/office/settings", label: "Website & email settings", icon: "⚙️" },
  ],
  engineer: [
    { href: "/engineer", label: "My jobs", icon: "🛠️" },
    { href: "/engineer/schedule", label: "My schedule", icon: "📅" },
  ],
};

const SALES: NavItem[] = [
  { href: "/office/estimates", label: "Estimates", icon: "📝" },
  { href: "/office/invoices", label: "Invoices", icon: "💷" },
  { href: "/office/invoices?f=proforma", label: "Pro-formas", icon: "🧾" },
  { href: "/office/price-list", label: "Price list", icon: "🏷️" },
];

// Bottom tabs on phones (everything else is under "More")
const TABS: Record<Profile["role"], Tab[]> = {
  office: [
    { href: "/office", label: "Dashboard", icon: "home" },
    { href: "/office/enquiries", label: "Enquiries", icon: "inbox" },
    { href: "/office/schedule", label: "Schedule", icon: "calendar" },
    { href: "#sales", label: "Sales", icon: "sales", sheet: SALES },
  ],
  customer: [
    { href: "/customer", label: "Home", icon: "home" },
    { href: "/customer/new-job", label: "Log a job", icon: "plus" },
    { href: "/customer/sites", label: "Sites", icon: "pin" },
    { href: "/customer/logins", label: "Logins", icon: "key" },
  ],
  engineer: [
    { href: "/engineer", label: "My jobs", icon: "wrench" },
    { href: "/engineer/schedule", label: "Schedule", icon: "calendar" },
  ],
};

const ACCOUNT: NavItem[] = [
  { href: "/account/app", label: "App settings", icon: "📱" },
  { href: "/account/password", label: "Change password", icon: "🔒" },
];

const ROLE_LABEL = { customer: "Client portal", office: "Office", engineer: "Engineer" };
const ROOT = { customer: "/customer", office: "/office", engineer: "/engineer" };

export async function PortalShell({ profile, children }: { profile: Profile; children: React.ReactNode }) {
  const tabs = TABS[profile.role];
  const inTabs = (href: string) => tabs.some((t) => t.href === href || t.sheet?.some((x) => x.href === href));
  const more = [...NAV[profile.role].filter((n) => !inTabs(n.href)), ...ACCOUNT];
  const locked = !!(await cookies()).get(LOCK_COOKIE)?.value;
  return (
    <div className="min-h-screen md:flex">
      <AppRuntime lockOn={locked} />
      {(profile.role === "engineer" || (profile.role === "office" && profile.is_engineer)) && <AutoClock base={profile.role === "engineer" ? "/engineer" : "/office"} />}
      {/* Phone: slim top bar */}
      <header className="sticky top-0 z-30 border-b border-brand-line bg-white/95 backdrop-blur md:hidden" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="flex items-center justify-between px-4 py-2.5">
          <Link href="/dashboard"><Logo size="sm" /></Link>
          <span className="rounded-full bg-brand-gold-light px-2.5 py-0.5 text-xs font-semibold text-brand-gold-dark">{ROLE_LABEL[profile.role]}</span>
        </div>
      </header>
      {/* Larger screens: sidebar */}
      <aside className="hidden border-r border-brand-line bg-white md:fixed md:inset-y-0 md:flex md:w-64 md:flex-col">
        <div className="px-5 py-5">
          <Link href="/dashboard"><Logo size="sm" /></Link>
        </div>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 pb-3">
          <NavLinks items={NAV[profile.role]} />
        </nav>
        <div className="border-t border-brand-line px-5 py-4 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-brand-gold-dark">{ROLE_LABEL[profile.role]}</div>
          <div className="truncate">{profile.full_name || profile.email}</div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-brand-mute">
            <Link href="/account/app" className="hover:text-brand-green-dark">App settings</Link>
            <form action="/auth/signout" method="post">
              <button className="hover:text-brand-green-dark">Sign out</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="flex-1 px-4 pb-28 pt-5 md:ml-64 md:px-10 md:py-8">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
      <MobileNav tabs={tabs} more={more} root={ROOT[profile.role]} name={profile.full_name || profile.email || ""} roleLabel={ROLE_LABEL[profile.role]} />
    </div>
  );
}
