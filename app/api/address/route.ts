// Address search (Google Places, UK only). The Google key stays on the server.
//   ?q=…&session=…   → suggestions
//   ?id=…&session=…  → full address split into our fields
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const KEY = process.env.GOOGLE_MAPS_API_KEY;

type Comp = { longText?: string; shortText?: string; types?: string[] };

export async function GET(req: NextRequest) {
  if (!KEY) return NextResponse.json({ error: "not_configured" }, { status: 503 });
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return NextResponse.json({ error: "Please sign in" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const session = (sp.get("session") ?? "").slice(0, 64);
  const id = sp.get("id");

  if (id) {
    if (!/^[A-Za-z0-9_-]{10,300}$/.test(id)) return NextResponse.json({ error: "Bad place" }, { status: 400 });
    const r = await fetch(`https://places.googleapis.com/v1/places/${id}?languageCode=en-GB&regionCode=GB${session ? `&sessionToken=${encodeURIComponent(session)}` : ""}`, {
      headers: { "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": "addressComponents,formattedAddress,location,types" },
      cache: "no-store",
    });
    if (!r.ok) return NextResponse.json({ error: "Couldn't get that address" }, { status: 502 });
    const p = (await r.json()) as { addressComponents?: Comp[]; formattedAddress?: string; location?: { latitude: number; longitude: number } };
    const get = (t: string) => p.addressComponents?.find((c) => c.types?.includes(t))?.longText ?? "";
    const sub = get("subpremise"), premise = get("premise");
    const street = [get("street_number"), get("route")].filter(Boolean).join(" ");
    const town = get("postal_town") || get("locality") || get("administrative_area_level_2");
    const district = get("sublocality") || get("neighborhood") || (get("locality") !== town ? get("locality") : "");
    let line1: string, line2: string;
    if (premise) {
      line1 = [sub && (/^\d/.test(sub) ? `Flat ${sub}` : sub), premise].filter(Boolean).join(", ");
      line2 = [street, district].filter(Boolean).join(", ");
    } else {
      line1 = [sub && (/^\d/.test(sub) ? `Flat ${sub}` : sub), street].filter(Boolean).join(", ");
      line2 = district;
    }
    return NextResponse.json({
      line1: line1 || (p.formattedAddress ?? "").split(",")[0] || "", line2, town, postcode: get("postal_code").toUpperCase(),
      lat: p.location?.latitude ?? null, lng: p.location?.longitude ?? null,
    });
  }

  const q = (sp.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 3) return NextResponse.json({ suggestions: [] });
  const r = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY },
    body: JSON.stringify({
      input: q, sessionToken: session || undefined, includedRegionCodes: ["gb"], languageCode: "en-GB", regionCode: "GB",
      // lean towards Greater Manchester, but anywhere in the UK still shows
      locationBias: { circle: { center: { latitude: 53.4808, longitude: -2.2426 }, radius: 50000 } },
    }),
    cache: "no-store",
  });
  if (!r.ok) return NextResponse.json({ error: "Address search isn't working right now" }, { status: 502 });
  const j = (await r.json()) as { suggestions?: { placePrediction?: { placeId: string; types?: string[]; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } }; text?: { text: string } } }[] };
  const suggestions = (j.suggestions ?? []).flatMap((s) => {
    const p = s.placePrediction;
    if (!p) return [];
    return [{
      id: p.placeId,
      main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "",
      secondary: p.structuredFormat?.secondaryText?.text ?? "",
      business: !!p.types?.some((t) => t === "establishment" || t === "point_of_interest"),
    }];
  });
  return NextResponse.json({ suggestions });
}
