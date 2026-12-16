"use client";

import { useState } from "react";
import { CustomerPicker } from "@/components/CustomerPicker";
import { SitePicker } from "@/components/SitePicker";

type Site = { id: string; name: string; postcode: string | null };
type Cust = { id: string; name: string; sites: Site[] };

/** Customer (type to search) then that customer's site, each with "+ New". */
export function CustomerSitePicker({ customers, defaultCustomer = "", defaultSite = "", onCustomer }: {
  customers: Cust[]; defaultCustomer?: string; defaultSite?: string; onCustomer?: (id: string) => void;
}) {
  const [customer, setCustomer] = useState(defaultCustomer);
  const [added, setAdded] = useState<Record<string, Site[]>>({}); // sites made with a new customer
  const sites = [...(customers.find((c) => c.id === customer)?.sites ?? []), ...(added[customer] ?? [])];
  // one site → pick it for you
  const site = customer === defaultCustomer && defaultSite ? defaultSite : sites.length === 1 ? sites[0].id : "";
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div>
        <label className="label">Customer</label>
        <CustomerPicker customers={customers.map((c) => ({ id: c.id, name: c.name }))} defaultValue={defaultCustomer} onChange={(id, newSite) => {
          if (newSite) setAdded((a) => ({ ...a, [id]: [newSite] }));
          setCustomer(id);
          onCustomer?.(id);
        }} />
      </div>
      <div>
        <label className="label">Site</label>
        {customer ? (
          <SitePicker key={customer} customerId={customer} sites={sites} defaultValue={site} name="site_id" />
        ) : (
          <select className="input" disabled><option>Choose the customer first</option></select>
        )}
      </div>
    </div>
  );
}
