// Receipt and certificate PDFs with a verification QR [FR-PAY-04, FR-TCC-03]. Deno only (npm: imports).
// Standard PDF fonts are used, so text is reduced to Latin-1 and amounts are written "NGN 1,000.00".
import { degrees, PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "npm:pdf-lib@1.17.1";
import qrcode from "npm:qrcode-generator@1.4.4";
import { latin1 } from "./docsign.ts";
import { LOGO_JPEG_BASE64 } from "./logo.ts";

const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.4, 0.4, 0.45);
const GREEN = rgb(0.05, 0.4, 0.25);

function drawQr(page: PDFPage, text: string, x: number, y: number, size: number) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const cell = size / n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) page.drawRectangle({ x: x + c * cell, y: y + size - (r + 1) * cell, width: cell + 0.2, height: cell + 0.2, color: INK });
    }
  }
}

type Line = [label: string, value: string];

async function render(title: string, subtitle: string, lines: Line[], qrUrl: string, signature: string, footer: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(latin1(title));
  doc.setProducer("GIRS e-Tax");
  const page = doc.addPage([595, 842]);
  const bold: PDFFont = await doc.embedFont(StandardFonts.HelveticaBold);
  const font: PDFFont = await doc.embedFont(StandardFonts.Helvetica);
  const mono: PDFFont = await doc.embedFont(StandardFonts.Courier);

  page.drawRectangle({ x: 0, y: 782, width: 595, height: 60, color: GREEN });
  page.drawText("GOMBE STATE INTERNAL REVENUE SERVICE", { x: 40, y: 808, size: 14, font: bold, color: rgb(1, 1, 1) });
  page.drawText(latin1(title), { x: 40, y: 740, size: 22, font: bold, color: INK });
  page.drawText(latin1(subtitle), { x: 40, y: 718, size: 11, font: font, color: MUTED });

  let y = 670;
  for (const [label, value] of lines) {
    page.drawText(latin1(label.toUpperCase()), { x: 40, y, size: 8, font: bold, color: MUTED });
    page.drawText(latin1(value), { x: 40, y: y - 15, size: 13, font, color: INK });
    y -= 46;
  }

  drawQr(page, qrUrl, 400, 80, 150);
  page.drawText("Scan to verify", { x: 428, y: 64, size: 9, font, color: MUTED });
  page.drawText("Signature", { x: 40, y: 120, size: 8, font: bold, color: MUTED });
  page.drawText(signature, { x: 40, y: 104, size: 11, font: mono, color: INK });
  page.drawText(latin1(footer), { x: 40, y: 60, size: 8, font, color: MUTED, maxWidth: 330, lineHeight: 11 });
  return await doc.save();
}

export type ReceiptData = { receiptNo: string; paidOn: string; name: string; tin: string; taxType: string; assessmentRef: string; issuedBy: string; method: string; amount: string; qrUrl: string; signature: string };

const NAVY = rgb(0.086, 0.133, 0.227);
const GOLD = rgb(0.788, 0.635, 0.29);
const WHITE = rgb(1, 1, 1);

/** Shrinks text until it fits `maxW`, and cuts it with ".." only as a last resort. */
function fit(text: string, font: PDFFont, size: number, maxW: number, min = 7): { text: string; size: number } {
  let t = latin1(text), sz = size;
  while (sz > min && font.widthOfTextAtSize(t, sz) > maxW) sz -= 0.5;
  while (t.length > 3 && font.widthOfTextAtSize(t, sz) > maxW) t = t.slice(0, -2);
  return { text: t, size: sz };
}

/** A5 landscape (210 x 148 mm) payment receipt: logo, details, amount panel and verification QR. */
export async function renderReceipt(d: ReceiptData): Promise<Uint8Array> {
  const W = 595.28, H = 419.53;
  const doc = await PDFDocument.create();
  doc.setTitle(latin1(`Payment receipt ${d.receiptNo}`));
  doc.setProducer("GIRS e-Tax");
  const page = doc.addPage([W, H]);
  const serifB = await doc.embedFont(StandardFonts.TimesRomanBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansB = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);

  // Frame
  page.drawRectangle({ x: 12, y: 12, width: W - 24, height: H - 24, borderColor: NAVY, borderWidth: 1.2 });
  page.drawRectangle({ x: 16, y: 16, width: W - 32, height: H - 32, borderColor: GOLD, borderWidth: 0.5 });

  // Watermark
  page.drawText("PAID", { x: 120, y: 120, size: 110, font: sansB, color: GREEN, opacity: 0.06, rotate: degrees(24) });

  // Header: logo, authority, receipt number
  const logo = await doc.embedJpg(Uint8Array.from(atob(LOGO_JPEG_BASE64), (c) => c.charCodeAt(0)));
  page.drawImage(logo, { x: 32, y: H - 90, width: 52, height: 52 });
  page.drawText("GOMBE STATE GOVERNMENT", { x: 96, y: H - 50, size: 7.5, font: sansB, color: MUTED });
  page.drawText("Internal Revenue Service", { x: 96, y: H - 69, size: 19, font: serifB, color: NAVY });
  page.drawText("GIRS e-Tax  |  Official payment receipt", { x: 96, y: H - 83, size: 8.5, font: sans, color: MUTED });
  const rn = fit(d.receiptNo, mono, 13, 190);
  page.drawText("RECEIPT NO.", { x: W - 32 - 190, y: H - 50, size: 7, font: sansB, color: MUTED });
  page.drawText(rn.text, { x: W - 32 - mono.widthOfTextAtSize(rn.text, rn.size), y: H - 66, size: rn.size, font: mono, color: NAVY });
  page.drawText(latin1(d.paidOn), { x: W - 32 - sans.widthOfTextAtSize(latin1(d.paidOn), 9), y: H - 80, size: 9, font: sans, color: INK });
  page.drawRectangle({ x: 32, y: H - 98, width: W - 64, height: 1.5, color: GOLD });

  // Details (left)
  const field = (label: string, value: string, x: number, y: number, w: number, big = false) => {
    page.drawText(label.toUpperCase(), { x, y, size: 6.8, font: sansB, color: MUTED });
    const f = fit(value || "-", big ? serifB : sans, big ? 15 : 10.5, w);
    page.drawText(f.text, { x, y: y - (big ? 16 : 14), size: f.size, font: big ? serifB : sans, color: INK });
  };
  const LX = 34, colW = 150;
  field("Received from", d.name, LX, H - 128, 320, true);
  field("TIN", d.tin, LX, H - 172, colW);
  field("Payment method", d.method, LX + 170, H - 172, colW);
  field("Payment for", d.taxType, LX, H - 214, 320);
  field("Invoice / assessment", d.assessmentRef, LX, H - 256, colW);
  field("Date paid", d.paidOn, LX + 170, H - 256, colW);
  field("Issued by", d.issuedBy, LX, H - 298, 320);

  // Amount panel and QR (right)
  const RX = W - 32 - 170;
  page.drawRectangle({ x: RX, y: H - 168, width: 170, height: 56, color: GREEN });
  page.drawText("AMOUNT PAID", { x: RX + 12, y: H - 128, size: 7, font: sansB, color: rgb(0.8, 0.92, 0.85) });
  const amt = fit(d.amount, serifB, 22, 146, 12);
  page.drawText(amt.text, { x: RX + 12, y: H - 155, size: amt.size, font: serifB, color: WHITE });
  drawQr(page, d.qrUrl, RX + 35, H - 292, 100);
  page.drawText("Scan to verify this receipt", { x: RX + (170 - sans.widthOfTextAtSize("Scan to verify this receipt", 7.5)) / 2, y: H - 304, size: 7.5, font: sans, color: MUTED });

  // Footer
  page.drawRectangle({ x: 32, y: 82, width: W - 64, height: 0.6, color: rgb(0.8, 0.8, 0.82) });
  page.drawText("DIGITAL SIGNATURE", { x: 34, y: 70, size: 6.5, font: sansB, color: MUTED });
  page.drawText(latin1(d.signature.slice(0, 48)), { x: 34, y: 58, size: 8, font: mono, color: INK });
  page.drawText("This receipt is computer generated and valid only when its QR code verifies on the GIRS website. Keep it as proof of payment.", { x: 34, y: 38, size: 7, font: serif, color: MUTED, maxWidth: W - 68 });
  return await doc.save();
}

export type CertificateData = { certificateNo: string; name: string; tin: string; years: string; issuedOn: string; validUntil: string; qrUrl: string; signature: string };
export const renderCertificate = (d: CertificateData) =>
  render("Tax Clearance Certificate", `Certificate ${d.certificateNo}`, [
    ["Certificate number", d.certificateNo], ["Taxpayer", d.name], ["TIN", d.tin],
    ["Years cleared", d.years], ["Issued on", d.issuedOn], ["Valid until", d.validUntil],
  ], d.qrUrl, d.signature, "Issued after a three-year compliance check and officer approval. Verify on the GIRS website.");

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Plain-text report of a data export, paginated. */
export async function renderExportReport(title: string, lines: string[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(latin1(title));
  doc.setProducer("GIRS e-Tax");
  const font = await doc.embedFont(StandardFonts.Courier);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let page = doc.addPage([595, 842]);
  let y = 800;
  page.drawText(latin1(title), { x: 40, y, size: 16, font: bold, color: INK });
  y -= 30;
  for (const raw of lines) {
    const heading = raw.startsWith("# ");
    if (y < 50) { page = doc.addPage([595, 842]); y = 800; }
    if (heading) y -= 8;
    page.drawText(latin1(heading ? raw.slice(2).toUpperCase() : raw), { x: 40, y, size: heading ? 10 : 8, font: heading ? bold : font, color: heading ? GREEN : INK });
    y -= heading ? 14 : 11;
  }
  return await doc.save();
}
