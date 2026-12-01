// Invoice PDF layout (FogoTech). Kept separate from the server code so it can be tested on its own.
// The pdf-lib module is passed in, so the same code runs in Supabase and in local tests.

// deno-lint-ignore-file no-explicit-any
export type InvoiceInput = {
  kind?: "invoice" | "estimate" | "proforma";
  payments?: { paid_on: string; amount: number; is_deposit: boolean }[];
  sectionSubtotals?: boolean;
  estimate?: { validDays: number; terms: string | null };
  invoice: { invoice_number: string; issue_date: string | null; due_date: string | null; terms: string | null; bill_to: string | null;
    reference: string | null; notes: string | null; total: number; amount_paid: number; status: string };
  lines: { kind: string; description: string | null; quantity: number; unit_price: number; line_total: number; image?: Uint8Array | null; optional?: boolean; optional_label?: string | null }[];
  site: { name: string | null; address_line1?: string | null; address_line2?: string | null; town?: string | null; postcode?: string | null } | null;
  jobNumber: string | null;
  customerName: string;
  template: { account_name: string | null; account_number: string | null; sort_code: string | null; extra_details: string | null; message: string | null; notice: string | null } | null;
  company: { address: string | null; phone: string | null; email: string | null };
  logo: Uint8Array | null; // PNG or JPG
};

export const ukDate = (d: string | null) =>
  d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "";
export const ukShort = (d: string | null) => (d ? new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC" }) : "");
export const gbp = (n: number) => Number(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function buildInvoicePdf(L: any, d: InvoiceInput): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = L;
  const GREEN = rgb(0x3d / 255, 0x8a / 255, 0x2a / 255); // Tradify-style invoice green
  const BRAND = rgb(0x29 / 255, 0x75 / 255, 0x42 / 255);
  const INK = rgb(0.08, 0.1, 0.09);
  const MUTE = rgb(0.37, 0.42, 0.39);
  const TINT = rgb(0.914, 0.945, 0.902);
  const RED = rgb(0.86, 0.2, 0.15);
  const AMBER_BG = rgb(0xfa / 255, 0xee / 255, 0xda / 255), AMBER_BAR = rgb(0xba / 255, 0x75 / 255, 0x17 / 255), AMBER_INK = rgb(0x63 / 255, 0x38 / 255, 0x06 / 255);
  const WHITE = rgb(1, 1, 1);

  const pdf = await PDFDocument.create();
  const isEst = d.kind === "estimate";
  const isPf = d.kind === "proforma";
  const docTitle = isEst ? "Estimate" : isPf ? "Pro-forma Invoice" : "Invoice";
  pdf.setTitle(`${docTitle} ${d.invoice.invoice_number}`);
  pdf.setAuthor("FogoTech Ltd");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(font.getCharacterSet());
  const clean = (s: unknown) => [...String(s ?? "").replace(/\r/g, "").replace(/\t/g, "  ")]
    .map((ch) => (ch === "\n" || ok.has(ch.codePointAt(0)!) ? ch : "")).join("");

  const W = 595.28, H = 841.89, M = 42, CW = W - 2 * M, BOTTOM = 52;
  let page = pdf.addPage([W, H]);
  let y = H - M;

  const wrap = (text: string, f: any, size: number, width: number) => {
    const out: string[] = [];
    for (const para of clean(text).split("\n")) {
      if (!para.trim()) { out.push(""); continue; }
      let line = "";
      for (const word of para.split(/ +/)) {
        const t = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(t, size) <= width) { line = t; continue; }
        if (line) out.push(line);
        let w = word;
        while (f.widthOfTextAtSize(w, size) > width) {
          let i = w.length;
          while (i > 1 && f.widthOfTextAtSize(w.slice(0, i), size) > width) i--;
          out.push(w.slice(0, i)); w = w.slice(i);
        }
        line = w;
      }
      out.push(line);
    }
    return out;
  };
  const text = (t: string, x: number, yy: number, size: number, f = font, color = INK) => page.drawText(clean(t), { x, y: yy, size, font: f, color });
  const right = (t: string, xr: number, yy: number, size: number, f = font, color = INK) => {
    const c = clean(t); page.drawText(c, { x: xr - f.widthOfTextAtSize(c, size), y: yy, size, font: f, color });
  };

  const addrLines = String(d.company.address ?? "").split(/\n+/).map((x) => x.trim()).filter(Boolean);

  // ---- Letterhead ----
  if (d.logo) {
    try {
      const img = d.logo[0] === 0x89 ? await pdf.embedPng(d.logo) : await pdf.embedJpg(d.logo);
      const w = 150, h = (img.height * w) / img.width;
      page.drawImage(img, { x: M, y: y - h, width: w, height: h });
    } catch { /* logo optional */ }
  }
  let ry = y - 2;
  for (const [i, l] of ["Fogotech Ltd", ...addrLines].entries()) { right(l, W - M, ry - 9, 9.5, i === 0 ? bold : font); ry -= 13; }
  y = Math.min(y - 100, ry - 10);

  // ---- Title ----
  text(docTitle, M, y - 22, 22, bold);
  right(d.invoice.invoice_number, W - M, y - 22, 22, bold);
  y -= 36;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.2, color: GREEN });

  // ---- Details box ----
  const pad = 14, size = 9.5, lh = 13;
  const c1x = M + pad, c1w = 136;
  const c2l = M + 160, c2v = M + 228, c2w = 110;
  const c3l = M + 345, c3v = M + 415;
  const col1 = wrap(d.invoice.bill_to || d.customerName, font, size, c1w);
  const siteAddr = d.site ? [d.site.address_line1, d.site.address_line2, d.site.town, d.site.postcode].filter(Boolean).join("\n") : "";
  const col2: [string, string[]][] = ([
    ["Site", d.site?.name ?? ""], ["Job Number", d.jobNumber ?? ""], ["Job Address", siteAddr], ["Reference", d.invoice.reference ?? ""],
  ] as [string, string][]).filter(([, v]) => v).map(([k, v]) => [k, wrap(v, font, size, c2w)]);
  const col3: [string, string[]][] = isEst ? [
    ["Date", [ukDate(d.invoice.issue_date)]],
    ["Expiry Date", [ukDate(d.invoice.due_date)]],
  ] : [
    [isPf ? "Date" : "Invoice Date", [ukDate(d.invoice.issue_date)]],
    ["Due Date", [d.invoice.terms === "receipt" || !d.invoice.terms ? ukDate(d.invoice.due_date ?? d.invoice.issue_date) : ukDate(d.invoice.due_date)]],
  ];
  const colH = (rows: [string, string[]][]) => rows.reduce((a, [, v]) => a + v.length * lh, 0);
  const boxH = Math.max(col1.length * lh, colH(col2), colH(col3)) + pad * 2 - 2;
  page.drawRectangle({ x: M, y: y - boxH, width: CW, height: boxH, color: TINT });
  let by = y - pad - size + 1;
  for (const l of col1) { text(l, c1x, by, size); by -= lh; }
  const drawCol = (rows: [string, string[]][], lx: number, vx: number) => {
    let yy = y - pad - size + 1;
    for (const [k, v] of rows) { text(k, lx, yy, size, bold); for (const l of v) { text(l, vx, yy, size); yy -= lh; } }
  };
  drawCol(col2, c2l, c2v); drawCol(col3, c3l, c3v);
  y -= boxH + 18;

  // ---- Lines table ----
  const xDesc = M + pad, rAmt = W - M - pad, rUnit = W - M - 110, rQty = W - M - 182;
  const descW = rQty - 40 - xDesc;
  const tableHeader = () => {
    page.drawRectangle({ x: M, y: y - 26, width: CW, height: 26, color: GREEN });
    const ty = y - 16.5;
    text("Description", xDesc, ty, 8.5, bold, WHITE);
    right("Quantity", rQty, ty, 8.5, bold, WHITE);
    right("Unit Price", rUnit, ty, 8.5, bold, WHITE);
    right("Amount", rAmt, ty, 8.5, bold, WHITE);
    y -= 26;
  };
  const newPage = () => { page = pdf.addPage([W, H]); y = H - M; };
  tableHeader();
  const sections = !!d.sectionSubtotals;
  // Once there's any heading, lines above the first heading get a subtotal too
  let secTotal = 0, secItems = 0, inSection = sections && d.lines.some((l) => l.kind === "heading");
  let secShown = false;
  const sectionSubtotal = () => {
    secShown = false;
    if (!sections || !inSection || !secItems) { secTotal = 0; secItems = 0; return; }
    if (y - 24 < BOTTOM) { newPage(); tableHeader(); }
    right("Subtotal", rUnit, y - 15, size, bold); right(gbp(secTotal), rAmt, y - 15, size, bold);
    y -= 24;
    flushOptional();
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: GREEN });
    secTotal = 0; secItems = 0; secShown = true;
  };
  // Optional items wait and print in a box under their section's subtotal
  let pendingOpt: typeof d.lines = [];
  const anyOptional = d.lines.some((l) => l.optional && l.kind === "item");
  const flushOptional = () => {
    if (!pendingOpt.length) return;
    const groups: { label: string; rows: typeof d.lines }[] = [];
    for (const o of pendingOpt) {
      const label = (o.optional_label || "Optional upgrade").trim();
      if (groups.length && groups[groups.length - 1].label === label) groups[groups.length - 1].rows.push(o);
      else groups.push({ label, rows: [o] });
    }
    for (const g of groups) {
      const rows = g.rows.map((o) => ({ o, desc: wrap(o.description ?? "", font, size, descW - 8) }));
      const h = 18 + rows.reduce((a, r) => a + r.desc.length * lh + 3, 0) + 4;
      if (y - h - 6 < BOTTOM) { newPage(); tableHeader(); }
      y -= 4;
      page.drawRectangle({ x: M + 4, y: y - h, width: CW - 8, height: h, color: AMBER_BG });
      page.drawRectangle({ x: M + 4, y: y - h, width: 3, height: h, color: AMBER_BAR });
      text(`${g.label} - not included`, xDesc + 4, y - 12, 8.5, bold, AMBER_INK);
      let oy = y - 18;
      for (const r of rows) {
        let ty = oy - size;
        for (const [i, l] of r.desc.entries()) {
          text(l, xDesc + 4, ty, size, font, AMBER_INK);
          if (i === 0) {
            right(String(Number(r.o.quantity)), rQty, ty, size, font, AMBER_INK);
            right(gbp(r.o.unit_price), rUnit, ty, size, font, AMBER_INK);
            right(gbp(r.o.line_total), rAmt - 4, ty, size, font, AMBER_INK);
          }
          ty -= lh;
        }
        oy -= r.desc.length * lh + 3;
      }
      y -= h + 4;
    }
    pendingOpt = [];
  };
  for (const ln of d.lines) {
    const isHead = ln.kind === "heading", isText = ln.kind === "text";
    if (isHead) { sectionSubtotal(); if (!sections || !secShown) flushOptional(); inSection = true; }
    if (ln.optional && !isHead && !isText) { pendingOpt.push(ln); continue; }
    const desc = wrap(ln.description ?? "", isHead ? bold : font, size, isText || isHead ? CW - 2 * pad : descW);
    // optional item picture, drawn under the description
    let pic: any = null, picW = 0, picH = 0;
    if (ln.image && !isHead && !isText) {
      try {
        pic = ln.image[0] === 0x89 ? await pdf.embedPng(ln.image) : await pdf.embedJpg(ln.image);
        const sc = Math.min(110 / pic.width, 75 / pic.height, 1);
        picW = pic.width * sc; picH = pic.height * sc;
      } catch { pic = null; }
    }
    const rowH = desc.length * lh + (sections ? (isHead ? 12 : 8) : 14) + (pic ? picH + 6 : 0);
    // keep a heading together with the line after it
    if (y - rowH - (isHead ? 40 : 0) < BOTTOM) { newPage(); tableHeader(); }
    let ty = y - (sections ? 6 : 8) - size;
    for (const [i, l] of desc.entries()) {
      text(l, xDesc, ty, size, isHead ? bold : font);
      if (i === 0 && !isHead && !isText) {
        right(String(Number(ln.quantity)), rQty, ty, size);
        right(gbp(ln.unit_price), rUnit, ty, size);
        right(gbp(ln.line_total), rAmt, ty, size);
      }
      ty -= lh;
    }
    if (pic) page.drawImage(pic, { x: xDesc, y: ty + lh - size - 2 - picH, width: picW, height: picH });
    y -= rowH;
    if (!isHead && !isText) { secTotal += Number(ln.line_total) || 0; secItems++; }
    if (!sections) page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: GREEN });
  }
  sectionSubtotal();
  flushOptional();
  if (sections && !inSection) page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: GREEN });

  // ---- Totals ----
  const paid = Number(d.invoice.amount_paid) || 0;
  const total = Number(d.invoice.total) || 0;
  const tx = M + CW / 2, labelR = W - M - 110;
  // Deposits from pro-formas show one by one with their date; other payments as one line
  const deposits = (d.payments ?? []).filter((p) => p.is_deposit);
  const otherPaid = Math.round((paid - deposits.reduce((a, p) => a + Number(p.amount), 0)) * 100) / 100;
  const needTotals = paid > 0 ? 112 + deposits.length * 18 + (otherPaid > 0 ? 18 : 0) : 90;
  if (y - needTotals < BOTTOM) newPage();
  y -= 26;
  right("Subtotal", labelR, y, size); right(gbp(total), rAmt, y, size);
  y -= 22;
  if (paid > 0) {
    page.drawLine({ start: { x: tx, y: y + 6 }, end: { x: W - M, y: y + 6 }, thickness: 0.6, color: MUTE });
    y -= 16;
    right("Total GBP", labelR, y, size, bold); right(gbp(total), rAmt, y, size, bold);
    for (const dep of deposits) {
      y -= 18;
      right(`Deposit paid ${ukShort(dep.paid_on)}`, labelR, y, size); right(`-${gbp(Number(dep.amount))}`, rAmt, y, size);
    }
    if (otherPaid > 0) {
      y -= 18;
      right("Less Amount Paid", labelR, y, size); right(gbp(otherPaid), rAmt, y, size);
    }
    y -= 12;
  }
  page.drawRectangle({ x: tx, y: y - 32, width: W - M - tx, height: 32, color: GREEN });
  right(paid > 0 ? (deposits.length ? "Balance" : "Amount Due") : "Total GBP", labelR, y - 21, 14, bold, WHITE);
  right(gbp(total - paid), rAmt, y - 21, 14, bold, WHITE);
  y -= 32 + 26;

  if (isEst) {
    const leftW = CW - 2 * pad;
    if (anyOptional && d.invoice.status !== "accepted") {
      for (const l of wrap("Optional items are not included in the total. To include any, please confirm which you'd like when you accept this estimate.", font, size, leftW)) {
        if (y - lh < BOTTOM) newPage();
        text(l, xDesc, y - size, size, font, AMBER_INK); y -= lh;
      }
      y -= 6;
    }
    const est = [`Quote Valid For ${d.estimate?.validDays ?? 30} Days`, ...(d.invoice.notes ? ["", d.invoice.notes] : []), ...(d.estimate?.terms ? [d.estimate.terms] : [])];
    for (const para of est) {
      for (const l of wrap(para, font, size, leftW)) {
        if (y - lh < BOTTOM) newPage();
        if (l) text(l, xDesc, y - size, size);
        y -= lh;
      }
    }
    return await finish();
  }

  // ---- Notes and payment details ----
  const leftW = CW - 2 * pad;
  const block: { t: string; f: any; s: number; c: any; gap?: number }[] = [];
  if (isPf) {
    for (const l of wrap("This is a pro-forma invoice – a request for payment in advance. A final invoice will follow, with this payment deducted.", font, size, leftW)) block.push({ t: l, f: font, s: size, c: INK });
    block.push({ t: "", f: font, s: 6, c: INK });
  }
  if (d.invoice.notes) { for (const l of wrap(d.invoice.notes, font, 10, leftW)) block.push({ t: l, f: font, s: 10, c: INK }); block.push({ t: "", f: font, s: 6, c: INK }); }
  const t = d.template;
  if (t?.notice) { for (const l of wrap(t.notice, font, 14, leftW)) block.push({ t: l, f: font, s: 14, c: RED, gap: 20 }); block.push({ t: "", f: font, s: 10, c: INK }); }
  if (t?.message) for (const l of wrap(t.message, font, size, leftW)) block.push({ t: l, f: font, s: size, c: INK });
  if (t && (t.account_number || t.sort_code || t.account_name)) {
    block.push({ t: "BACS payments to:", f: font, s: size, c: INK });
    if (t.account_name) block.push({ t: t.account_name, f: font, s: size, c: INK });
    if (t.account_number) block.push({ t: `Account number: ${t.account_number}`, f: font, s: size, c: INK });
    if (t.sort_code) block.push({ t: `Sort code: ${t.sort_code}`, f: font, s: size, c: INK });
  }
  if (t?.extra_details) for (const l of wrap(t.extra_details, font, size, leftW)) block.push({ t: l, f: font, s: size, c: INK });
  for (const b of block) {
    const g = b.gap ?? (b.s + 4);
    if (y - g < BOTTOM) newPage();
    if (b.t) text(b.t, xDesc, y - b.s, b.s, b.f, b.c);
    y -= g;
  }

  // ---- Payment advice slip ----
  const custLines = wrap(d.customerName, font, size, W - M - pad - (M + CW / 2 + 90));
  const slipH = Math.max((addrLines.length + 2) * lh, (custLines.length + 4) * lh) + 30;
  y -= 40;
  if (y - slipH < BOTTOM) { newPage(); }
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.2, color: GREEN });
  let sy = y - 14 - size + 2;
  text("Payment Advice", xDesc + 6, sy, size, bold);
  for (const l of ["Fogotech Ltd", ...addrLines]) { sy -= lh; text(l, xDesc + 6, sy, size); }
  const sl = M + CW / 2 + 10, sv = sl + 80;
  let vy = y - 14 - size + 2;
  const row = (k: string, v: string[]) => { text(k, sl, vy, size, bold); for (const l of v) { text(l, sv, vy, size); vy -= lh; } };
  row("Customer", custLines);
  row(isPf ? "Pro-forma No" : "Invoice No", [d.invoice.invoice_number]);
  row("Amount Due", [gbp(total - paid)]);
  row("Due Date", [d.invoice.terms === "receipt" || !d.invoice.terms ? "On receipt" : ukDate(d.invoice.due_date)]);
  text("Amount Enclosed", sl, vy, size, bold);
  page.drawLine({ start: { x: sl + bold.widthOfTextAtSize("Amount Enclosed", size) + 8, y: vy - 4 }, end: { x: W - M, y: vy - 4 }, thickness: 0.6, color: GREEN });

  return await finish();

  async function finish() {
  // ---- Footer ----
  const pages = pdf.getPages();
  const legal = "Fogotech Ltd  |  Registered in England and Wales, company no. 17198313";
  pages.forEach((p: any, i: number) => {
    p.drawText(`${i + 1} / ${pages.length}`, { x: M + pad, y: 26, size: 8, font: bold, color: INK });
    const lw = font.widthOfTextAtSize(legal, 7.5);
    p.drawText(legal, { x: W - M - lw, y: 26, size: 7.5, font, color: MUTE });
  });
  void BRAND;
  return await pdf.save();
  }
}
