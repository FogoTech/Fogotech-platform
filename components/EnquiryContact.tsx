"use client";

import { useRef, useState } from "react";
import { CustomerSitePicker } from "@/components/CustomerSitePicker";

type Site = { id: string; name: string; postcode: string | null };
type Cust = { id: string; name: string; email: string | null; phone: string | null; sites: Site[] };

/** Who the enquiry is from: an existing customer (and site) or someone new. */
export function EnquiryContact({ customers }: { customers: Cust[] }) {
  const [mode, setMode] = useState<"new" | "existing">("new");
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const filled = useRef<{ name: string; phone: string; email: string }>({ name: "", phone: "", email: "" });

  // Fill the contact boxes from the customer, unless you've typed something else in them
  const fill = (id: string) => {
    const c = customers.find((x) => x.id === id);
    const set = (el: HTMLInputElement | null, key: "name" | "phone" | "email", value: string) => {
      if (!el) return;
      if (!el.value || el.value === filled.current[key]) { el.value = value; filled.current[key] = value; }
    };
    set(nameRef.current, "name", c?.name ?? "");
    set(phoneRef.current, "phone", c?.phone ?? "");
    set(emailRef.current, "email", c?.email ?? "");
  };

  const tab = (m: "new" | "existing", label: string) => (
    <button type="button" onClick={() => setMode(m)}
      className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${mode === m ? "bg-brand-green text-white" : "bg-white text-brand-green-dark"}`}>{label}</button>
  );

  return (
    <>
      <div className="md:col-span-2">
        <label className="label">Who is it from?</label>
        <div className="flex gap-1 rounded-xl border border-brand-line bg-brand-bg p-1">
          {tab("new", "New contact")}
          {tab("existing", "Existing customer")}
        </div>
      </div>
      {mode === "existing" && (
        <div className="md:col-span-2">
          <CustomerSitePicker customers={customers.map((c) => ({ id: c.id, name: c.name, sites: c.sites }))} onCustomer={fill} />
          <p className="mt-1 text-xs text-brand-mute">The contact details below are filled in from the customer – change them if someone else called.</p>
        </div>
      )}
      <div><label className="label">{mode === "existing" ? "Contact name" : "Name"}</label><input ref={nameRef} className="input" name="name" required autoFocus /></div>
      <div><label className="label">Phone</label><input ref={phoneRef} className="input" name="phone" type="tel" /></div>
      <div><label className="label">Email</label><input ref={emailRef} className="input" name="email" type="email" /></div>
    </>
  );
}
