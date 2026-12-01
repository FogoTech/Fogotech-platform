// Hebrew dates and Yamim Tovim (diaspora) for the schedule, worked out from the built-in Hebrew calendar.

const fmt = new Intl.DateTimeFormat("en-GB-u-ca-hebrew", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const MONTH_NAMES: Record<string, string> = { Tishri: "Tishrei", Heshvan: "Cheshvan", Tamuz: "Tammuz" };

type Heb = { day: number; month: string; year: number };

function heb(date: string): Heb {
  const parts = fmt.formatToParts(new Date(`${date}T12:00:00Z`));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { day: Number(get("day")), month: get("month"), year: Number(get("year")) };
}

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 Sun … 6 Sat

/** "12 Kislev" */
export function hebrewDate(date: string) {
  const h = heb(date);
  return `${h.day} ${MONTH_NAMES[h.month] ?? h.month}`;
}

export type Holiday = { name: string; yomTov: boolean; fast?: boolean };

/** Yom Tov / festival / fast for a date (diaspora), or null. */
export function jewishDay(date: string): Holiday | null {
  const { day: d, month: m } = heb(date);
  const wd = weekday(date);
  const yt = (name: string): Holiday => ({ name, yomTov: true });
  const fest = (name: string): Holiday => ({ name, yomTov: false });
  const fast = (name: string): Holiday => ({ name, yomTov: false, fast: true });
  // Fasts that move to Sunday when they fall on Shabbat
  const movedFast = (month: string, day: number, name: string) =>
    (m === month && d === day && wd !== 6) || (m === month && d === day + 1 && wd === 0 && heb(addDays(date, -1)).day === day) ? fast(name) : null;

  if (m === "Tishri") {
    if (d === 1) return yt("Rosh Hashana I");
    if (d === 2) return yt("Rosh Hashana II");
    const g = movedFast("Tishri", 3, "Fast of Gedalya"); if (g) return g;
    if (d === 9) return fest("Erev Yom Kippur");
    if (d === 10) return { name: "Yom Kippur", yomTov: true, fast: true };
    if (d === 14) return fest("Erev Sukkot");
    if (d === 15) return yt("Sukkot I");
    if (d === 16) return yt("Sukkot II");
    if (d >= 17 && d <= 20) return fest("Chol Hamoed Sukkot");
    if (d === 21) return fest("Hoshana Rabba");
    if (d === 22) return yt("Shemini Atzeret");
    if (d === 23) return yt("Simchat Torah");
  }
  // Chanukah: 8 days from 25 Kislev
  for (let k = 0; k < 8; k++) {
    const h = k === 0 ? { day: d, month: m } : heb(addDays(date, -k));
    if (h.month === "Kislev" && h.day === 25) return fest(`Chanukah – day ${k + 1}`);
  }
  if (m === "Kislev" && d === 24) return fest("Erev Chanukah");
  if (m === "Tevet" && d === 10) return fast("Asara B'Tevet");
  if (m === "Shevat" && d === 15) return fest("Tu B'Shvat");
  if (m === "Adar I" && d === 14) return fest("Purim Katan");
  if (m === "Adar" || m === "Adar II") {
    // Ta'anit Esther: 13 Adar, or the Thursday before when it falls on Shabbat
    if ((d === 13 && wd !== 6) || (d === 11 && wd === 4)) return fast("Ta'anit Esther");
    if (d === 14) return fest("Purim");
    if (d === 15) return fest("Shushan Purim");
  }
  if (m === "Nisan") {
    if (d === 14) return fest("Erev Pesach");
    if (d === 15) return yt("Pesach I");
    if (d === 16) return yt("Pesach II");
    if (d >= 17 && d <= 20) return fest("Chol Hamoed Pesach");
    if (d === 21) return yt("Pesach VII");
    if (d === 22) return yt("Pesach VIII");
  }
  if (m === "Iyar" && d === 18) return fest("Lag BaOmer");
  if (m === "Sivan") {
    if (d === 5) return fest("Erev Shavuot");
    if (d === 6) return yt("Shavuot I");
    if (d === 7) return yt("Shavuot II");
  }
  { const f = movedFast("Tamuz", 17, "17 Tammuz"); if (f) return f; }
  { const f = movedFast("Av", 9, "Tisha B'Av"); if (f) return f; }
  if (m === "Elul" && d === 29) return fest("Erev Rosh Hashana");
  return null;
}

export const isShabbat = (date: string) => weekday(date) === 6;
