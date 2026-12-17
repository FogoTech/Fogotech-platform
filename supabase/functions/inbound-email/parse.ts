// Turns a received email into enquiry details. Kept separate so it can be tested on its own.

export type Addr = { name: string | null; email: string | null };

export function parseAddr(s: string | null | undefined): Addr {
  const v = String(s ?? "").trim();
  if (!v) return { name: null, email: null };
  const angle = v.match(/^(.*?)\s*<\s*([^<>\s]+@[^<>\s]+)\s*>/);
  if (angle) return { name: clean(angle[1]) || null, email: angle[2].toLowerCase() };
  const mailto = v.match(/^(.*?)\s*\[mailto:([^\]\s]+@[^\]\s]+)\]/i);
  if (mailto) return { name: clean(mailto[1]) || null, email: mailto[2].toLowerCase() };
  const bare = v.match(/([A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);
  if (bare) {
    const name = clean(v.replace(bare[1], "").replace(/[<>()\[\]]/g, ""));
    return { name: name || null, email: bare[1].toLowerCase() };
  }
  return { name: clean(v) || null, email: null };
}

const clean = (s: string) => s.replace(/^["'\s*]+|["'\s*]+$/g, "").replace(/\s+/g, " ").trim();

export function htmlToText(html: string) {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d|table|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export const stripSubject = (s: string | null | undefined) =>
  String(s ?? "").replace(/^\s*((fw|fwd|re|aw|wg)\s*:\s*)+/i, "").trim();

const HEADER = /^\s*\**\s*(from|von|de)\s*:\s*\**\s*(.+)$/im;

/**
 * A staff member forwarded a customer's email: find the original sender, subject and message
 * underneath the forward header ("From: … Sent: … Subject: …"). Text above it is the staff note.
 */
export function parseForward(text: string) {
  const m = HEADER.exec(text);
  if (!m) return null;
  const note = text.slice(0, m.index).replace(/[-_=]{5,}.*$/s, "").replace(/-+\s*(original|forwarded) message\s*-+/i, "").trim();
  const rest = text.slice(m.index);
  const lines = rest.split(/\r?\n/);
  let i = 0, subject: string | null = null;
  const from = parseAddr(m[2]);
  // header lines (From / Sent / Date / To / Cc / Subject) end at the first blank line after them
  for (; i < lines.length; i++) {
    const l = lines[i].replace(/\*/g, "").trim();
    if (!l) { if (i > 0) break; else continue; }
    const s = l.match(/^(subject|betreff|objet)\s*:\s*(.*)$/i);
    if (s) subject = s[2].trim();
    if (!/^(from|sent|date|to|cc|subject|von|gesendet|an|betreff|de|envoy[ée]|à|objet)\s*:/i.test(l) && i > 0) break;
  }
  const body = lines.slice(i).join("\n").trim();
  // Outlook sometimes shows "From: Name" with the address on the next line or not at all
  if (!from.email) {
    const nearby = rest.slice(0, 400).match(/([A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);
    if (nearby) from.email = nearby[1].toLowerCase();
  }
  return { from, subject, body, note };
}

/** First UK-looking phone number that isn't one of ours. */
export function findPhone(text: string, ours: string[]) {
  const own = ours.map((p) => p.replace(/\D/g, "").replace(/^44/, "0").slice(-10)).filter(Boolean);
  const re = /(?:\+?44\s?\(?0?\)?|\b0)\s?\d(?:[\s-]?\d){8,10}\b/g;
  for (const m of text.matchAll(re)) {
    const digits = m[0].replace(/\D/g, "").replace(/^440?/, "0");
    if (digits.length < 10 || digits.length > 11) continue;
    if (own.includes(digits.slice(-10))) continue;
    return m[0].trim();
  }
  return null;
}

/** Drops the earlier conversation that email programs quote underneath a reply. */
export function trimQuoted(text: string) {
  const cut = text.search(/^\s*(on .{5,80} wrote:|-{2,}\s*original message\s*-{2,}|_{10,})\s*$/im);
  return (cut > 0 ? text.slice(0, cut) : text).trim();
}
