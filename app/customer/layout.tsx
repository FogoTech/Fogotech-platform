import { appMetadata, appViewport } from "@/lib/app-meta";
import { redirect } from "next/navigation";
import { PortalShell } from "@/components/PortalShell";
import { requireProfile } from "@/lib/auth";

export const metadata = appMetadata;
export const viewport = appViewport;

export default async function CustomerLayout({ children }: { children: React.ReactNode }) {
  const { profile } = await requireProfile(["customer"]);
  if (!profile.customer_id) redirect("/pending");
  return <PortalShell profile={profile}>{children}</PortalShell>;
}
