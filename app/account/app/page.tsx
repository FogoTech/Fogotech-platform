import type { Metadata } from "next";
import { PortalShell } from "@/components/PortalShell";
import { AppLockSettings, InstallGuide, NotificationSettings } from "@/components/AppSettings";
import { AutoClockSetting } from "@/components/AutoClock";
import { requireProfile } from "@/lib/auth";
import { appMetadata, appViewport } from "@/lib/app-meta";

export const metadata: Metadata = { ...appMetadata, title: "App settings | FogoTech" };
export const viewport = appViewport;

export default async function AppPage() {
  const { profile } = await requireProfile();
  return (
    <PortalShell profile={profile}>
      <h1 className="text-2xl font-bold">App settings</h1>
      <div className="mt-5 max-w-xl space-y-5">
        <InstallGuide />
        <NotificationSettings role={profile.role} />
        {(profile.role === "engineer" || profile.is_engineer) && <AutoClockSetting />}
        <AppLockSettings user={{ id: profile.id, email: profile.email ?? "", name: profile.full_name ?? "" }} />
      </div>
    </PortalShell>
  );
}
