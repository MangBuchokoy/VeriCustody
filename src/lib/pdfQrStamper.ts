import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import type {
  DocumentType,
  PrivacyMode,
  StampPosition,
  StampScope,
} from '../types/document';
import { buildVerificationUrl } from './lifecycle';

export interface StampFooterOptions {
  trackingId: string;
  verificationUrl?: string;
  privacyMode: PrivacyMode;
  pinCode?: string;
  position: StampPosition;
  scope: StampScope;
  footerMicroLabel?: string;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function generateQrCodeDataUrl(
  text: string,
  sizePx = 256
): Promise<string> {
  return QRCode.toDataURL(text, {
    width: sizePx,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
}

export async function stampQrFooterOnPdf(
  pdfBytes: ArrayBuffer | Uint8Array,
  options: StampFooterOptions
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const verifyUrl =
    options.verificationUrl || buildVerificationUrl(options.trackingId);
  const qrDataUrl = await generateQrCodeDataUrl(verifyUrl, 240);
  const qrImageBytes = dataUrlToUint8Array(qrDataUrl);
  const qrImage = await pdfDoc.embedPng(qrImageBytes);

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.CourierBold);

  const pages = pdfDoc.getPages();
  const targetPages = options.scope === 'page-1' ? pages.slice(0, 1) : pages;

  const boxWidth = 258;
  const boxHeight = 58;
  const marginX = 24;
  const marginY = 16;

  for (const page of targetPages) {
    const { width } = page.getSize();
    let boxX = marginX;
    if (options.position === 'bottom-center') {
      boxX = Math.max(marginX, (width - boxWidth) / 2);
    } else if (options.position === 'bottom-right') {
      boxX = Math.max(marginX, width - boxWidth - marginX);
    }

    // Crisp white footer card with subtle navy hairline border
    page.drawRectangle({
      x: boxX,
      y: marginY,
      width: boxWidth,
      height: boxHeight,
      color: rgb(0.985, 0.99, 0.995),
      borderColor: rgb(0.06, 0.09, 0.16),
      borderWidth: 0.75,
    });

    // Authoritative deep navy left strip inside the stamp block (4px)
    page.drawRectangle({
      x: boxX,
      y: marginY,
      width: 3.5,
      height: boxHeight,
      color: rgb(0.06, 0.09, 0.16),
    });

    // QR Code
    const qrSize = 46;
    const qrX = boxX + 8;
    const qrY = marginY + (boxHeight - qrSize) / 2;
    page.drawImage(qrImage, {
      x: qrX,
      y: qrY,
      width: qrSize,
      height: qrSize,
    });

    // Text metadata beside QR
    const textX = qrX + qrSize + 8;
    const topY = marginY + boxHeight - 13;

    page.drawText(`ID: ${options.trackingId}`, {
      x: textX,
      y: topY,
      size: 8.5,
      font: fontMono,
      color: rgb(0.06, 0.09, 0.16),
    });

    if (options.privacyMode === 'PIN_PROTECTED' && options.pinCode) {
      page.drawText(`Verification PIN: ${options.pinCode}`, {
        x: textX,
        y: topY - 12,
        size: 8,
        font: fontBold,
        color: rgb(0.71, 0.33, 0.04),
      });
    } else if (options.privacyMode === 'AGENCY_INTERNAL') {
      page.drawText('Access: Agency Internal Only', {
        x: textX,
        y: topY - 12,
        size: 7.5,
        font: fontBold,
        color: rgb(0.12, 0.25, 0.69),
      });
    } else {
      page.drawText('Access: Public Verification', {
        x: textX,
        y: topY - 12,
        size: 7.5,
        font: fontBold,
        color: rgb(0.02, 0.47, 0.34),
      });
    }

    const displayUrl =
      verifyUrl.length > 38 ? `...${verifyUrl.slice(-35)}` : verifyUrl;
    page.drawText(displayUrl, {
      x: textX,
      y: topY - 23,
      size: 6.3,
      font: fontRegular,
      color: rgb(0.28, 0.33, 0.41),
    });

    const microLabel =
      (options.footerMicroLabel || '').trim() ||
      'Scan to verify PNPKI signature & custody trail';
    page.drawText(microLabel.slice(0, 52), {
      x: textX,
      y: topY - 34,
      size: 6.2,
      font: fontRegular,
      color: rgb(0.39, 0.45, 0.55),
    });
  }

  return pdfDoc.save();
}

export interface OfficialSamplePdfInput {
  title: string;
  referenceNumber: string;
  documentType: DocumentType;
  designatedSignatory: string;
  issuingOffice: string;
  bodyParagraphs?: string[];
}

export async function createOfficialSamplePdf(
  input: OfficialSamplePdfInput
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([612, 792]); // US Letter
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // Header Letterhead
  page.drawText('REPUBLIC OF THE PHILIPPINES', {
    x: 56,
    y: height - 58,
    size: 9,
    font: fontBold,
    color: rgb(0.28, 0.33, 0.41),
  });

  page.drawText((input.issuingOffice || 'GOVERNMENT OFFICE').toUpperCase(), {
    x: 56,
    y: height - 74,
    size: 12,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });

  page.drawLine({
    start: { x: 56, y: height - 88 },
    end: { x: width - 56, y: height - 88 },
    thickness: 1.2,
    color: rgb(0.06, 0.09, 0.16),
  });

  // Document Type & Ref
  page.drawText(`${input.documentType.toUpperCase()} NO. ${input.referenceNumber}`, {
    x: 56,
    y: height - 118,
    size: 10.5,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });

  page.drawText(`DATE: ${new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })}`, {
    x: 56,
    y: height - 136,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.28, 0.33, 0.41),
  });

  // Subject
  page.drawText('SUBJECT:', {
    x: 56,
    y: height - 170,
    size: 10,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });

  const titleLines = wrapText(input.title, 70);
  let cursorY = height - 170;
  for (let i = 0; i < titleLines.length; i += 1) {
    page.drawText(titleLines[i], {
      x: 118,
      y: cursorY,
      size: 10,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    cursorY -= 15;
  }

  page.drawLine({
    start: { x: 56, y: cursorY - 8 },
    end: { x: width - 56, y: cursorY - 8 },
    thickness: 0.5,
    color: rgb(0.8, 0.84, 0.88),
  });

  cursorY -= 36;
  const paragraphs = input.bodyParagraphs ?? [
    '1. Pursuant to Republic Act No. 8792 (Electronic Commerce Act of 2000) and the Philippine National Public Key Infrastructure (PNPKI) framework, this official issuance is digitally signed and registered in the office custody ledger.',
    '2. Receiving offices, external partner agencies, and oversight auditors may verify the authenticity of this document and inspect its complete chain of custody by scanning the QR verification footer stamped at the bottom margin.',
    '3. Any unauthorized alteration of this electronic record invalidates the embedded cryptographic signature and its SHA-256 integrity digest. For strict compliance and immediate dissemination.',
  ];

  for (const para of paragraphs) {
    const lines = wrapText(para, 82);
    for (const line of lines) {
      page.drawText(line, {
        x: 56,
        y: cursorY,
        size: 10,
        font: fontRegular,
        color: rgb(0.15, 0.19, 0.27),
      });
      cursorY -= 15;
    }
    cursorY -= 10;
  }

  // Signatory block
  cursorY -= 26;
  page.drawText('BY AUTHORITY OF THE OFFICE:', {
    x: 56,
    y: cursorY,
    size: 8.5,
    font: fontBold,
    color: rgb(0.39, 0.45, 0.55),
  });
  cursorY -= 28;
  page.drawText(input.designatedSignatory || 'Authorized Signatory', {
    x: 56,
    y: cursorY,
    size: 11,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  cursorY -= 14;
  page.drawText('Digitally Signed via DICT PNPKI Certificate', {
    x: 56,
    y: cursorY,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.28, 0.33, 0.41),
  });

  return pdfDoc.save();
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}
