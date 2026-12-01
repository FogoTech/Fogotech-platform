"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { NavItem } from "@/components/NavLinks";

export type Tab = { href: string; label: string; icon: keyof typeof ICONS };

const P = (d: string) => <path d={d} />;
const ICONS = {
  home: <>{P("M3 10.5 12 3l9 7.5")}{P("M5 9.5V20h5v-6h4v6h5V9.5")}</>,
  users: <>{P("M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19")}<circle cx="10" cy="7.5" r="3.5" />{P("M20 19v-1.5a3.5 3.5 0 0 0-2.5-3.35")}{P("M15.5 4.2a3.5 3.5 0 0 1 0 6.6")}</>,
  estimate: <>{P("M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z")}{P("M14 3v5h5")}{P("M8.5 13h7")}{P("M8.5 16.5h5")}</>,
  invoice: <>{P("M6 3h12v18l-3-2-3 2-3-2-3 2z")}{P("M14.5 8.5a2.2 2.2 0 0 0-4 1.2V15h4.5")}{P("M9.5 12.5h3.5")}</>,
  plus: <><circle cx="12" cy="12" r="9" />{P("M12 8v8")}{P("M8 12h8")}</>,
  pin: <>{P("M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z")}<circle cx="12" cy="10" r="2.3" /></>,
  key: <><circle cx="8" cy="15" r="4" />{P("M11 12l8-8")}{P("M16 7l2.5 2.5")}{P("M18.5 4.5 21 7")}</>,
  wrench: <>{P("M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5")}{P("M14.5 6.5 17 4a4 4 0 0 1 3 3l-2.5 2.5")}</>,
  report: <>{P("M9 4h6v3H9z")}{P("M7 5.5H5.5v15h13v-15H17")}{P("M8.5 12l2 2 4-4")}</>,
  more: <><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></>,
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}

const activeFor = (path: string, href: string, root: string) =>
  href === root ? path === root : path === href || path.startsWith(href + "/");

/** Phone navigation: a bottom tab bar plus a "More" sheet with everything else. Hidden on larger screens. */
export function MobileNav({ tabs, more, root, name, roleLabel }: { tabs: Tab[]; more: NavItem[]; root: string; name: string; roleLabel: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);
  const inMore = !tabs.some((t) => activeFor(path, t.href, root));

  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-brand-line bg-white/95 backdrop-blur md:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="mx-auto flex max-w-lg">
          {tabs.map((t) => {
            const on = activeFor(path, t.href, root);
            return (
              <Link key={t.href} href={t.href} className={`flex flex-1 flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] ${on ? "font-semibold text-brand-green" : "text-brand-mute"}`}>
                <Icon name={t.icon} />
                {t.label}
              </Link>
            );
          })}
          <button type="button" onClick={() => setOpen(true)} className={`flex flex-1 flex-col items-center gap-0.5 pb-1.5 pt-2 text-[11px] ${inMore ? "font-semibold text-brand-green" : "text-brand-mute"}`}>
            <Icon name="more" />
            More
          </button>
        </div>
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="More">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-2xl bg-white shadow-xl" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 12px)" }}>
            <div className="sticky top-0 flex items-center justify-between border-b border-brand-line bg-white px-5 py-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-brand-gold-dark">{roleLabel}</div>
                <div className="text-sm font-medium">{name}</div>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-full bg-brand-bg px-3 py-1 text-sm">Close</button>
            </div>
            <ul className="divide-y divide-brand-line px-2">
              {more.map((m) => (
                <li key={m.href}>
                  <Link href={m.href} className={`flex items-center gap-3 rounded-lg px-3 py-3.5 text-[15px] ${activeFor(path, m.href, root) ? "font-semibold text-brand-green" : ""}`}>
                    <span className="w-6 text-center text-lg">{m.icon}</span>
                    {m.label}
                    {m.soon && <span className="ml-auto text-[10px] font-semibold uppercase text-brand-gold-dark">soon</span>}
                  </Link>
                </li>
              ))}
              <li>
                <form action="/auth/signout" method="post">
                  <button className="flex w-full items-center gap-3 px-3 py-3.5 text-left text-[15px] text-brand-mute">
                    <span className="w-6 text-center text-lg">↩︎</span>Sign out
                  </button>
                </form>
              </li>
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
