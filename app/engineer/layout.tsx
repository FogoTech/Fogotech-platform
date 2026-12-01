import { appMetadata, appViewport } from "@/lib/app-meta";
import { PortalShell } from "@/components/PortalShell";
import { requireProfile } from "@/lib/auth";

export const metadata = appMetadata;
export const viewport = appViewport;

export default async function EngineerLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireProfile(["engineer"]);
  return <PortalShell profile={profile}>{children}</PortalShell>;
}
