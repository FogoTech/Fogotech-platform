import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Which version of the app a screen was loaded from (used to offer "refresh" after an update)
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA ?? "dev" },
};

export default nextConfig;
