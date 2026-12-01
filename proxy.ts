import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { LOCK_COOKIE, UNLOCK_COOKIE, isUnlocked } from "@/lib/applock";

const PROTECTED = ["/dashboard", "/office", "/engineer", "/customer", "/account", "/pending", "/reports", "/invoices", "/estimates"];

export async function proxy(request: NextRequest) {
  // portal.fogotech.co.uk goes straight to the login / dashboard
  const host = request.headers.get("host") ?? "";
  if (host.startsWith("portal.") && request.nextUrl.pathname === "/") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;

  const path = request.nextUrl.pathname;
  if (!signedIn && PROTECTED.some((p) => path === p || path.startsWith(p + "/"))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // App lock: this phone has the lock on and it isn't unlocked → unlock screen
  const device = request.cookies.get(LOCK_COOKIE)?.value;
  if (signedIn && device && PROTECTED.some((p) => path === p || path.startsWith(p + "/"))) {
    const uid = String(data!.claims.sub);
    if (!(await isUnlocked(device, request.cookies.get(UNLOCK_COOKIE)?.value, uid))) {
      const url = request.nextUrl.clone();
      url.pathname = "/unlock";
      url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
      return NextResponse.redirect(url, 303);
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
