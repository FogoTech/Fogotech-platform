import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { UnlockScreen } from "@/components/UnlockScreen";
import { appMetadata, appViewport } from "@/lib/app-meta";

export const metadata: Metadata = { ...appMetadata, title: "Unlock | FogoTech" };
export const viewport = appViewport;

export default async function UnlockPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("full_name, email").eq("id", data.claims.sub).maybeSingle();
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/unlock") ? next : "/dashboard";
  return <UnlockScreen name={profile?.full_name || ""} next={safeNext} />;
}
