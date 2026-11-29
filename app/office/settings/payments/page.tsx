import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { Notice, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";

async function saveTemplate(formData: FormData) {
  "use server";
  const { supabase } = await requireProfile(["office"]);
  const id = String(formData.get("id") ?? "") || null;
  const get = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const makeDefault = formData.get("is_default") === "on";
  const row = {
    name: get("name") ?? "Payment details", account_name: get("account_name"), account_number: get("account_number"),
    sort_code: get("sort_code"), extra_details: get("extra_details"), message: get("message"), notice: get("notice"),
    active: formData.get("active") !== "off",
  };
  if (makeDefault) await supabase.from("payment_templates").update({ is_default: false }).eq("is_default", true);
  const res = id
    ? await supabase.from("payment_templates").update({ ...row, ...(makeDefault ? { is_default: true } : {}) }).eq("id", id)
    : await supabase.from("payment_templates").insert({ ...row, is_default: makeDefault });
  if (res.error) redirect(`/office/settings/payments?error=${encodeURIComponent(res.error.message)}`);
  // Make sure one template is the default
  const { data: def } = await supabase.from("payment_templates").select("id").eq("is_default", true).maybeSingle();
  if (!def) {
    const { data: first } = await supabase.from("payment_templates").select("id").eq("active", true).order("created_at").limit(1).maybeSingle();
    if (first) await supabase.from("payment_templates").update({ is_default: true }).eq("id", first.id);
  }
  redirect("/office/settings/payments?saved=1");
}

async function archiveTemplate(formData: FormData) {
  "use server";
  const { supabase } = await requireProfile(["office"]);
  await supabase.from("payment_templates").update({ active: false, is_default: false }).eq("id", String(formData.get("id")));
  redirect("/office/settings/payments?saved=1");
}

type T = { id: string; name: string; account_name: string | null; account_number: string | null; sort_code: string | null;
  extra_details: string | null; message: string | null; notice: string | null; is_default: boolean };

function TemplateForm({ t }: { t?: T }) {
  return (
    <form action={saveTemplate} className="grid gap-3 md:grid-cols-2">
      {t && <input type="hidden" name="id" value={t.id} />}
      <div className="md:col-span-2"><label className="label">Template name (shown as a button on invoices)</label>
        <input className="input" name="name" required defaultValue={t?.name ?? ""} placeholder="e.g. Main account" /></div>
      <div><label className="label">Account name</label><input className="input" name="account_name" defaultValue={t?.account_name ?? "Fogotech Ltd"} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div><label className="label">Account number</label><input className="input" name="account_number" inputMode="numeric" defaultValue={t?.account_number ?? ""} /></div>
        <div><label className="label">Sort code</label><input className="input" name="sort_code" defaultValue={t?.sort_code ?? ""} placeholder="00-00-00" /></div>
      </div>
      <div className="md:col-span-2"><label className="label">Other details (optional)</label>
        <textarea className="input min-h-14" name="extra_details" defaultValue={t?.extra_details ?? ""} placeholder="e.g. IBAN, or 'Please quote the invoice number'" /></div>
      <div className="md:col-span-2"><label className="label">Message above the bank details</label>
        <input className="input" name="message" defaultValue={t?.message ?? "PLEASE LET US HAVE YOUR REMITTANCE BY RETURN"} /></div>
      <div className="md:col-span-2"><label className="label">Highlighted notice in red (optional)</label>
        <input className="input" name="notice" defaultValue={t?.notice ?? ""} placeholder="e.g. PLEASE NOTE: NEW BANK ACCOUNT DETAILS" /></div>
      <label className="flex items-center gap-2 text-sm md:col-span-2">
        <input type="checkbox" name="is_default" defaultChecked={t?.is_default ?? false} className="h-5 w-5 accent-brand-green" /> Use by default on new invoices
      </label>
      <div><SubmitButton>{t ? "Save" : "Add template"}</SubmitButton></div>
    </form>
  );
}

export default async function PaymentTemplates({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireProfile(["office"]);
  const { data } = await supabase.from("payment_templates").select("*").eq("active", true).order("sort_order").order("created_at");
  const templates = (data ?? []) as T[];
  return (
    <>
      <Link href="/office/invoices" className="mb-2 inline-block text-sm text-brand-green hover:underline">← Invoices</Link>
      <PageHeader title="Payment details" />
      {sp.saved && <Notice tone="success">Saved.</Notice>}
      {sp.error && <Notice tone="error">{sp.error}</Notice>}
      <p className="mb-4 text-sm text-brand-mute">
        Each template is a set of bank details and wording printed at the bottom of an invoice. On each invoice you pick one with a tap.
        Changing a template changes it on any invoice you send or re-send afterwards.
      </p>
      <div className="space-y-4">
        {templates.map((t) => (
          <details key={t.id} className="card" open={templates.length === 1}>
            <summary className="flex cursor-pointer items-center justify-between font-semibold">
              <span>{t.name}{t.is_default && <span className="ml-2 rounded-full bg-brand-green px-2 py-0.5 text-xs text-white">Default</span>}</span>
              <span className="text-sm font-normal text-brand-mute">{[t.sort_code, t.account_number ? `••••${t.account_number.slice(-4)}` : null].filter(Boolean).join(" · ")}</span>
            </summary>
            <div className="mt-3"><TemplateForm t={t} /></div>
            <form action={archiveTemplate} className="mt-3">
              <input type="hidden" name="id" value={t.id} />
              <SubmitButton className="text-xs text-red-700 underline" pendingText="Removing…">Remove this template</SubmitButton>
            </form>
          </details>
        ))}
        <div className="card">
          <div className="mb-3 font-semibold">{templates.length ? "Add another template" : "Add your first payment details"}</div>
          <TemplateForm />
        </div>
      </div>
    </>
  );
}
