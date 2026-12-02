/** "Navigate" to a site: Google Maps directions (opens the Maps app on a phone), or Waze. */
export function NavigateButtons({ site }: { site: { name?: string | null; address_line1?: string | null; address_line2?: string | null; town?: string | null; postcode?: string | null } | null }) {
  if (!site) return null;
  const addr = [site.address_line1, site.address_line2, site.town, site.postcode].filter(Boolean).join(", ");
  if (!addr) return null;
  const q = encodeURIComponent(addr);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <a href={`https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`} target="_blank" rel="noopener" className="btn-primary px-4 py-2">🧭 Navigate</a>
      <a href={`https://waze.com/ul?q=${q}&navigate=yes`} target="_blank" rel="noopener" className="btn-secondary px-3 py-2">Waze</a>
      <span className="min-w-0 truncate text-sm text-brand-mute">{addr}</span>
    </div>
  );
}
