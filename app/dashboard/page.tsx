import { appMetadata, appViewport } from "@/lib/app-meta";
import { redirect } from "next/navigation";
import { requireProfile, homeFor } from "@/lib/auth";

export const metadata = appMetadata;
export const viewport = appViewport;

export default async function Dashboard() {
  const { profile } = await requireProfile();
  redirect(homeFor(profile));
}
