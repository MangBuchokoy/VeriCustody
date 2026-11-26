import forge from 'node-forge';
import type { PnpkiSignatureMetadata } from '../types/document';

export interface PdfSignatureInspectionResult {
  hasSignature: boolean;
  byteRangeValid: boolean;
  signatureParsed: boolean;
  warning?: string;
  metadata?: PnpkiSignatureMetadata;
  sha256Hash: string;
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const md = forge.md.sha256.create();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  md.update(binary, 'raw');
  return md.digest().toHex();
}

function uint8ToLatin1(bytes: Uint8Array): string {
  let result = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    result += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return result;
}

function hexToBinaryString(hex: string): string {
  const cleanHex = hex.replace(/[^0-9a-fA-F]/g, '');
  let out = '';
  for (let i = 0; i < cleanHex.length; i += 2) {
    const byte = parseInt(cleanHex.slice(i, i + 2), 16);
    if (!Number.isNaN(byte)) {
      out += String.fromCharCode(byte);
    }
  }
  return out;
}

function stripTrailingZeroPaddingFromDer(binaryDer: string): string {
  if (binaryDer.length < 2 || binaryDer.charCodeAt(0) !== 0x30) {
    return binaryDer;
  }
  const secondByte = binaryDer.charCodeAt(1);
  let headerLen = 2;
  let contentLen = 0;

  if ((secondByte & 0x80) === 0) {
    contentLen = secondByte;
  } else {
    const numLenBytes = secondByte & 0x7f;
    if (numLenBytes === 0 || numLenBytes > 4 || binaryDer.length < 2 + numLenBytes) {
      return binaryDer;
    }
    headerLen = 2 + numLenBytes;
    for (let i = 0; i < numLenBytes; i += 1) {
      contentLen = (contentLen << 8) | binaryDer.charCodeAt(2 + i);
    }
  }

  const totalLen = headerLen + contentLen;
  if (totalLen > 0 && totalLen <= binaryDer.length) {
    return binaryDer.slice(0, totalLen);
  }
  return binaryDer;
}

function formatSerialNumber(serialHex: string): string {
  const clean = serialHex.replace(/^0+/, '').toUpperCase() || '00';
  const padded = clean.length % 2 === 1 ? `0${clean}` : clean;
  return padded.match(/.{1,2}/g)?.join(':') || padded;
}

function getAttributeValue(
  attributes: Array<{ shortName?: string; name?: string; value?: unknown }>,
  shortName: string
): string | undefined {
  const found = attributes.find(
    (attr) => attr.shortName === shortName || attr.name === shortName
  );
  return typeof found?.value === 'string' ? found.value : undefined;
}

export async function inspectPdfSignature(
  buffer: ArrayBuffer
): Promise<PdfSignatureInspectionResult> {
  const bytes = new Uint8Array(buffer);
  const sha256Hash = await computeSha256Hex(buffer);

  if (bytes.length < 16) {
    return {
      hasSignature: false,
      byteRangeValid: false,
      signatureParsed: false,
      sha256Hash,
      warning: 'File is too small to be a valid PDF document.',
    };
  }

  const text = uint8ToLatin1(bytes);
  if (!text.startsWith('%PDF-')) {
    return {
      hasSignature: false,
      byteRangeValid: false,
      signatureParsed: false,
      sha256Hash,
      warning: 'Uploaded file does not have a valid %PDF- header.',
    };
  }

  const byteRangeRegex = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  const byteRangeMatches = [...text.matchAll(byteRangeRegex)];

  if (byteRangeMatches.length === 0) {
    return {
      hasSignature: false,
      byteRangeValid: false,
      signatureParsed: false,
      sha256Hash,
      warning:
        'No embedded /ByteRange PKCS#7 digital signature dictionary was detected in this PDF. Please sign the QR-stamped PDF with your DICT PNPKI .p12 certificate in Adobe Acrobat Reader or Foxit, or enable Test Mode below to simulate a valid certificate.',
    };
  }

  // Inspect the last signature revision in the PDF
  const lastMatch = byteRangeMatches[byteRangeMatches.length - 1];
  const byteRange: [number, number, number, number] = [
    Number(lastMatch[1]),
    Number(lastMatch[2]),
    Number(lastMatch[3]),
    Number(lastMatch[4]),
  ];

  const [start1, len1, start2, len2] = byteRange;
  const coversEndOfFile = start2 + len2 >= bytes.length - 8 && start2 + len2 <= bytes.length;
  const byteRangeValid =
    start1 === 0 &&
    len1 > 0 &&
    start2 > start1 + len1 &&
    len2 > 0 &&
    coversEndOfFile;

  // Locate /Contents <...> near the ByteRange match
  const matchIndex = lastMatch.index ?? 0;
  const searchWindowStart = Math.max(0, matchIndex - 2048);
  const searchWindowEnd = Math.min(text.length, matchIndex + 131072);
  const windowSlice = text.slice(searchWindowStart, searchWindowEnd);

  const contentsMatch = windowSlice.match(/\/Contents\s*<([0-9a-fA-F\s]+)>/);
  if (!contentsMatch) {
    return {
      hasSignature: true,
      byteRangeValid,
      signatureParsed: false,
      sha256Hash,
      warning:
        'A /ByteRange entry was found, but the corresponding /Contents PKCS#7 payload could not be extracted.',
    };
  }

  const hexPayload = contentsMatch[1];
  const rawBinaryDer = hexToBinaryString(hexPayload);
  const trimmedDer = stripTrailingZeroPaddingFromDer(rawBinaryDer);

  try {
    const asn1 = forge.asn1.fromDer(trimmedDer, false);
    const p7 = forge.pkcs7.messageFromAsn1(asn1) as unknown as {
      certificates?: forge.pki.Certificate[];
      rawCapture?: {
        authenticatedAttributes?: Array<{ type?: string; value?: unknown }>;
      };
    };

    const certs = p7.certificates ?? [];
    if (certs.length === 0) {
      return {
        hasSignature: true,
        byteRangeValid,
        signatureParsed: false,
        sha256Hash,
        warning:
          'PKCS#7 structure found, but no embedded X.509 signer certificate was present.',
      };
    }

    // Prefer the leaf certificate (first or non-CA certificate)
    const leafCert = certs[0];
    const subjectCN =
      getAttributeValue(leafCert.subject.attributes, 'CN') ||
      getAttributeValue(leafCert.subject.attributes, 'O') ||
      'PNPKI Signatory';

    const issuerCN = getAttributeValue(leafCert.issuer.attributes, 'CN');
    const issuerO = getAttributeValue(leafCert.issuer.attributes, 'O');
    const issuer =
      issuerCN && issuerO && issuerCN !== issuerO
        ? `${issuerCN} (${issuerO})`
        : issuerCN || issuerO || 'DICT GovCA';

    const serialNumber = formatSerialNumber(leafCert.serialNumber || '00');

    // Attempt to read signingTime attribute (OID 1.2.840.113549.1.9.5)
    let signingTimestamp = new Date().toISOString();
    const authAttrs = p7.rawCapture?.authenticatedAttributes;
    if (Array.isArray(authAttrs)) {
      const timeAttr = authAttrs.find((attr) => {
        const oidBytes = attr.type;
        if (typeof oidBytes === 'string') {
          try {
            return forge.asn1.derToOid(oidBytes) === '1.2.840.113549.1.9.5';
          } catch {
            return false;
          }
        }
        return false;
      });
      if (timeAttr && Array.isArray(timeAttr.value) && timeAttr.value.length > 0) {
        const firstVal = timeAttr.value[0] as { value?: string };
        if (typeof firstVal?.value === 'string') {
          const parsedDate = new Date(firstVal.value);
          if (!Number.isNaN(parsedDate.getTime())) {
            signingTimestamp = parsedDate.toISOString();
          }
        }
      }
    } else if (leafCert.validity?.notBefore) {
      signingTimestamp = leafCert.validity.notBefore.toISOString();
    }

    return {
      hasSignature: true,
      byteRangeValid,
      signatureParsed: true,
      sha256Hash,
      warning: byteRangeValid
        ? undefined
        : 'Signature found, but /ByteRange does not cover the full document. Possible post-signing modification detected.',
      metadata: {
        signatoryCommonName: subjectCN,
        issuer,
        serialNumber,
        signingTimestamp,
        sha256Hash,
        byteRangeValid,
        byteRange,
        isSimulated: false,
      },
    };
  } catch (err) {
    return {
      hasSignature: true,
      byteRangeValid,
      signatureParsed: false,
      sha256Hash,
      warning: `Found PDF signature dictionary, but failed to parse PKCS#7 ASN.1 structure: ${
        err instanceof Error ? err.message : 'Unknown ASN.1 error'
      }`,
    };
  }
}

export async function buildSimulatedPnpkiMetadata(
  buffer: ArrayBuffer,
  signatoryCommonName: string,
  issuingOffice: string
): Promise<PnpkiSignatureMetadata> {
  const sha256Hash = await computeSha256Hex(buffer);
  const serialBytes = Array.from({ length: 8 }, (_, idx) =>
    ((sha256Hash.charCodeAt(idx) * 17 + idx * 31) % 256)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase()
  ).join(':');

  return {
    signatoryCommonName: signatoryCommonName || 'Authorized Office Signatory',
    issuer: `DICT PNPKI GovCA (${issuingOffice || 'Republic of the Philippines'})`,
    serialNumber: serialBytes,
    signingTimestamp: new Date().toISOString(),
    sha256Hash,
    byteRangeValid: true,
    byteRange: [0, Math.max(256, Math.floor(buffer.byteLength * 0.72)), Math.floor(buffer.byteLength * 0.85), buffer.byteLength - Math.floor(buffer.byteLength * 0.85)],
    isSimulated: true,
  };
}

/**
 * Utility used in tests and verification to embed a genuine PKCS#7 /ByteRange + /Contents
 * signature block into a PDF byte buffer using node-forge so the real parser can be verified end-to-end.
 */
export function createPkcs7SignedPdfForTesting(
  pdfBytes: Uint8Array,
  signerCommonName = 'Maria Elena R. Santos',
  issuerCommonName = 'DICT PNPKI GovCA G2'
): ArrayBuffer {
  const keys = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '4a91c0227f189b04';
  cert.validity.notBefore = new Date('2026-01-01T00:00:00Z');
  cert.validity.notAfter = new Date('2028-01-01T00:00:00Z');
  cert.setSubject([
    { name: 'commonName', value: signerCommonName },
    { name: 'organizationName', value: 'Department of Information and Communications Technology' },
    { name: 'countryName', value: 'PH' },
  ]);
  cert.setIssuer([
    { name: 'commonName', value: issuerCommonName },
    { name: 'organizationName', value: 'DICT Philippine National PKI' },
    { name: 'countryName', value: 'PH' },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(uint8ToLatin1(pdfBytes), 'raw');
  p7.addCertificate(cert);
  p7.addSigner({
    key: keys.privateKey,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date('2026-11-25T10:15:00Z') as unknown as string },
    ],
  });
  p7.sign({ detached: true });

  const derBytes = forge.asn1.toDer(p7.toAsn1()).getBytes();
  let hexSig = '';
  for (let i = 0; i < derBytes.length; i += 1) {
    hexSig += derBytes.charCodeAt(i).toString(16).padStart(2, '0');
  }

  const baseStr = uint8ToLatin1(pdfBytes);
  const sigHeader = '\n99 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange [0 ';
  const part1End = baseStr.length + sigHeader.length;
  const placeholder = `000000 000000 000000] /Contents <`;
  const contentsStartOffset = part1End + placeholder.length - 1;
  const paddedHex = hexSig.padEnd(hexSig.length + 32, '0');
  const sigTrailer = ` >>\nendobj\n%%EOF`;

  // Compute exact ByteRange numbers with fixed-width padding so offsets stay exact
  const headerPrefix = `${baseStr}\n99 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached `;
  const brStub = '/ByteRange [0 11111111 22222222 33333333] ';
  const contentsPrefix = '/Contents <';
  const beforeContents = headerPrefix + brStub + contentsPrefix;
  const len1 = beforeContents.length - 1; // up to '<'
  const start2 = len1 + 1 + paddedHex.length + 1; // right after '>'
  const len2 = sigTrailer.length;

  const actualBr = `/ByteRange [0 ${len1} ${start2} ${len2}]`.padEnd(brStub.length - 1, ' ') + ' ';
  const fullPdfStr = `${headerPrefix}${actualBr}${contentsPrefix}${paddedHex}>${sigTrailer}`;

  const out = new Uint8Array(fullPdfStr.length);
  for (let i = 0; i < fullPdfStr.length; i += 1) {
    out[i] = fullPdfStr.charCodeAt(i) & 0xff;
  }
  void contentsStartOffset;
  return out.buffer;
}
