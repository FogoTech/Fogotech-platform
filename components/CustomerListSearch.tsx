"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

type C = { id: string; name: string; email: string | null; phone: string | null; sites: number; jobs: number };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9@. ]+/g, " ").replace(/\s+/g, " ").trim();

/** Filters as you type: names starting with what you typed come first, then a word starting with it, then anywhere. */
export function CustomerListSearch({ customers, initial = "" }: { customers: C[]; initial?: string }) {
  const [q, setQ] = useState(initial);
  const shown = useMemo(() => {
    const n = norm(q);
    if (!n) return customers;
    const score = (c: C) => {
      const name = norm(c.name);
      if (name.startsWith(n)) return 0;
      if (name.split(" ").some((w) => w.startsWith(n))) return 1;
      if (name.includes(n)) return 2;
      if (norm(`${c.email ?? ""} ${c.phone ?? ""}`).includes(n) || (c.phone ?? "").replace(/\D/g, "").includes(n.replace(/\D/g, "") || "~")) return 3;
      return 9;
    };
    return customers.map((c) => ({ c, s: score(c) })).filter((x) => x.s < 9)
      .sort((a, b) => a.s - b.s || a.c.name.localeCompare(b.c.name)).map((x) => x.c);
  }, [q, customers]);

  return (
    <>
      <div className="relative mb-4 max-w-sm">
        <input className="input pr-9" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customers…"
          autoComplete="off" enterKeyHint="search" aria-label="Search customers" />
        {q && <button type="button" onClick={() => setQ("")} aria-label="Clear" className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-lg text-brand-mute">×</button>}
      </div>
      {q && <p className="mb-2 text-sm text-brand-mute">{shown.length} match{shown.length === 1 ? "" : "es"}</p>}
      <div className="overflow-hidden rounded-xl border border-brand-line bg-white shadow-sm">
        <ul className="divide-y divide-brand-line">
          {shown.map((c) => (
            <li key={c.id}>
              <Link href={`/office/customers/${c.id}`} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm hover:bg-brand-bg">
                <span className="font-semibold">{c.name}</span>
                <span className="text-stone-500">{c.sites} site{c.sites === 1 ? "" : "s"} · {c.jobs} job{c.jobs === 1 ? "" : "s"}</span>
              </Link>
            </li>
          ))}
          {!shown.length && <li className="px-4 py-6 text-center text-sm text-brand-mute">No customers match &ldquo;{q}&rdquo;.</li>}
        </ul>
      </div>
    </>
  );
}
