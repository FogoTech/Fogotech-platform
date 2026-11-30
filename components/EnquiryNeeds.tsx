import { ENQUIRY_SERVICES, ENQUIRY_WORK_TYPES } from "@/lib/site-shared";

const pill = "inline-block cursor-pointer select-none rounded-full border border-brand-line bg-white px-3 py-1.5 text-sm transition " +
  "peer-checked:border-brand-green peer-checked:bg-brand-green peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand-green";

/** "Type of work" (pick one) and "What do you need?" (tick any) for enquiry forms. */
export function EnquiryNeeds({ you = false }: { you?: boolean }) {
  return (
    <>
      <fieldset>
        <legend className="label">Type of work</legend>
        <div className="flex flex-wrap gap-2">
          {ENQUIRY_WORK_TYPES.map((t) => (
            <label key={t}><input type="radio" name="work_type" value={t} className="peer sr-only" /><span className={pill}>{t}</span></label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">What {you ? "do you" : "do they"} need? <span className="font-normal text-brand-mute">(tick all that apply)</span></legend>
        <div className="flex flex-wrap gap-2">
          {ENQUIRY_SERVICES.map((x) => (
            <label key={x}><input type="checkbox" name="service" value={x} className="peer sr-only" /><span className={pill}>{x}</span></label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
