import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import type { DocumentRecord } from '../types/document';

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:image\/png;base64,/, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 3)}...`;
}

export async function generateHardcopyQrStickerPdf(
  record: DocumentRecord,
  verificationUrl: string,
  officeName: string
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([612, 792]); // Letter portrait
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontMono = await pdfDoc.embedFont(StandardFonts.CourierBold);

  const qrDataUrl = await QRCode.toDataURL(verificationUrl, {
    width: 240,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
  const qrImage = await pdfDoc.embedPng(base64ToUint8Array(qrDataUrl));

  // Cut-out Sticker Card Container (top half of Letter page — ideal as folder cover sticker)
  const boxX = 48;
  const boxY = 442;
  const boxW = 516;
  const boxH = 302;

  page.drawRectangle({
    x: boxX,
    y: boxY,
    width: boxW,
    height: boxH,
    color: rgb(1, 1, 1),
    borderColor: rgb(0.2, 0.25, 0.33),
    borderWidth: 1.5,
    borderDashArray: [6, 4],
  });

  // Top dark header strip inside sticker
  page.drawRectangle({
    x: boxX,
    y: boxY + boxH - 42,
    width: boxW,
    height: 42,
    color: rgb(0.06, 0.09, 0.16),
  });

  page.drawText('VERICUSTODY · HARDCOPY QR ROUTING STICKER', {
    x: boxX + 16,
    y: boxY + boxH - 20,
    size: 10,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  page.drawText(truncateText(officeName || 'Government Office', 58), {
    x: boxX + 16,
    y: boxY + boxH - 34,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.8, 0.84, 0.9),
  });

  page.drawText(record.trackingId, {
    x: boxX + boxW - 135,
    y: boxY + boxH - 25,
    size: 11,
    font: fontMono,
    color: rgb(0.4, 0.9, 0.65),
  });

  // Left QR Code Box
  const qrSize = 128;
  const qrX = boxX + 18;
  const qrY = boxY + boxH - 42 - 18 - qrSize;
  page.drawRectangle({
    x: qrX - 4,
    y: qrY - 4,
    width: qrSize + 8,
    height: qrSize + 8,
    borderColor: rgb(0.8, 0.84, 0.9),
    borderWidth: 1,
  });
  page.drawImage(qrImage, {
    x: qrX,
    y: qrY,
    width: qrSize,
    height: qrSize,
  });

  page.drawText('SCAN TO TRACK / LOG', {
    x: qrX + 14,
    y: qrY - 16,
    size: 7.5,
    font: fontBold,
    color: rgb(0.2, 0.25, 0.33),
  });

  if (record.privacyMode === 'PIN_PROTECTED' && record.pinCode) {
    page.drawRectangle({
      x: qrX - 4,
      y: qrY - 40,
      width: qrSize + 8,
      height: 18,
      color: rgb(1, 0.97, 0.88),
      borderColor: rgb(0.85, 0.65, 0.2),
      borderWidth: 0.75,
    });
    page.drawText(`PIN: ${record.pinCode}`, {
      x: qrX + 22,
      y: qrY - 34,
      size: 9.5,
      font: fontMono,
      color: rgb(0.55, 0.3, 0.05),
    });
  } else if (record.privacyMode === 'AGENCY_INTERNAL') {
    page.drawRectangle({
      x: qrX - 4,
      y: qrY - 40,
      width: qrSize + 8,
      height: 18,
      color: rgb(0.93, 0.96, 1),
      borderColor: rgb(0.3, 0.45, 0.85),
      borderWidth: 0.75,
    });
    page.drawText('AGENCY INTERNAL', {
      x: qrX + 16,
      y: qrY - 34,
      size: 8.5,
      font: fontBold,
      color: rgb(0.12, 0.25, 0.69),
    });
  }

  // Right Metadata Fields
  const metaX = qrX + qrSize + 24;
  let curY = boxY + boxH - 64;

  const fields: Array<[string, string]> = [
    ['DOCUMENT / VOUCHER TYPE', record.documentType],
    ['VOUCHER / CONTROL NO.', record.referenceNumber],
    ['TITLE / PARTICULARS', truncateText(record.title, 48)],
    ['PAYEE / CLAIMANT', truncateText(record.payee || '—', 46)],
    ['AMOUNT', truncateText(record.amount || '—', 32)],
    ['CERTIFYING / SIGNATORY', truncateText(record.designatedSignatory, 44)],
    ['PERSON IN CHARGE', truncateText(record.personInCharge || record.createdBy, 44)],
  ];

  for (const [label, value] of fields) {
    page.drawText(label, {
      x: metaX,
      y: curY,
      size: 6.5,
      font: fontBold,
      color: rgb(0.4, 0.45, 0.55),
    });
    page.drawText(value, {
      x: metaX,
      y: curY - 10,
      size: 9,
      font: label === 'VOUCHER / CONTROL NO.' || label === 'AMOUNT' ? fontMono : fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    curY -= 26;
  }

  // Verification URL footer inside sticker
  page.drawText(`Verify URL: ${truncateText(verificationUrl, 78)}`, {
    x: boxX + 16,
    y: boxY + 14,
    size: 7,
    font: fontRegular,
    color: rgb(0.35, 0.4, 0.48),
  });

  // Bottom half: Physical Routing Sign-Off Log Table (for attachment to voucher folder)
  const tableTop = 408;
  page.drawText('PHYSICAL ROUTING & RECEIVING SIGN-OFF LOG (CUT ALONG DASHED LINE TO ATTACH)', {
    x: boxX,
    y: tableTop + 8,
    size: 8.5,
    font: fontBold,
    color: rgb(0.2, 0.25, 0.33),
  });

  const colWidths = [90, 150, 130, 76, 70];
  const headers = ['DATE / TIME', 'RECEIVING UNIT', 'RECEIVED BY (NAME)', 'STATUS', 'INITIAL'];
  const rowH = 26;

  // Header row
  let cx = boxX;
  for (let i = 0; i < headers.length; i += 1) {
    page.drawRectangle({
      x: cx,
      y: tableTop - rowH,
      width: colWidths[i],
      height: rowH,
      color: rgb(0.95, 0.96, 0.98),
      borderColor: rgb(0.75, 0.78, 0.84),
      borderWidth: 0.75,
    });
    page.drawText(headers[i], {
      x: cx + 6,
      y: tableTop - 16,
      size: 7,
      font: fontBold,
      color: rgb(0.2, 0.25, 0.33),
    });
    cx += colWidths[i];
  }

  // 10 blank sign-off rows
  for (let r = 1; r <= 10; r += 1) {
    const ry = tableTop - (r + 1) * rowH;
    cx = boxX;
    for (let i = 0; i < colWidths.length; i += 1) {
      page.drawRectangle({
        x: cx,
        y: ry,
        width: colWidths[i],
        height: rowH,
        borderColor: rgb(0.8, 0.84, 0.88),
        borderWidth: 0.6,
      });
      cx += colWidths[i];
    }
  }

  return pdfDoc.save();
}
