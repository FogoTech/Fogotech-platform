import { appMetadata, appViewport } from "@/lib/app-meta";
import { PortalShell } from "@/components/PortalShell";
import { requireProfile } from "@/lib/auth";

export const metadata = appMetadata;
export const viewport = appViewport;

export default async function OfficeLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireProfile(["office"]);
  return <PortalShell profile={profile}>{children}</PortalShell>;
}
