import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import {
  buildSimulatedPnpkiMetadata,
  createPkcs7SignedPdfForTesting,
  inspectPdfSignature,
} from './pdfSignatureParser';

test('inspectPdfSignature detects unsigned PDF and returns clear warning', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const bytes = await doc.save();

  const result = await inspectPdfSignature(bytes.buffer as ArrayBuffer);
  assert.equal(result.hasSignature, false);
  assert.equal(result.signatureParsed, false);
  assert.ok(result.sha256Hash.length === 64);
  assert.match(result.warning ?? '', /No embedded \/ByteRange/i);
});

test('inspectPdfSignature extracts real PKCS#7 X.509 metadata and validates ByteRange', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const baseBytes = await doc.save();

  const signedBuffer = createPkcs7SignedPdfForTesting(
    baseBytes,
    'Usec. Ramon Villanueva',
    'DICT PNPKI GovCA G2'
  );

  const result = await inspectPdfSignature(signedBuffer);
  assert.equal(result.hasSignature, true);
  assert.equal(result.byteRangeValid, true);
  assert.equal(result.signatureParsed, true);
  assert.equal(result.metadata?.signatoryCommonName, 'Usec. Ramon Villanueva');
  assert.match(result.metadata?.issuer ?? '', /DICT PNPKI GovCA G2/);
  assert.equal(result.metadata?.serialNumber, '4A:91:C0:22:7F:18:9B:04');
  assert.equal(result.metadata?.isSimulated, false);
});

test('inspectPdfSignature flags post-signing ByteRange tampering when bytes are appended', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const baseBytes = await doc.save();
  const signedBuffer = createPkcs7SignedPdfForTesting(baseBytes);

  // Append 25 unauthorized bytes past EOF
  const orig = new Uint8Array(signedBuffer);
  const tampered = new Uint8Array(orig.length + 25);
  tampered.set(orig, 0);
  tampered.fill(0x20, orig.length);

  const result = await inspectPdfSignature(tampered.buffer);
  assert.equal(result.hasSignature, true);
  assert.equal(result.byteRangeValid, false);
  assert.match(result.warning ?? '', /post-signing modification/i);
});

test('buildSimulatedPnpkiMetadata produces deterministic SHA-256 and GovCA metadata', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const baseBytes = await doc.save();
  const meta = await buildSimulatedPnpkiMetadata(
    baseBytes.buffer as ArrayBuffer,
    'Dir. Elena Santos',
    'DICT Region IV-A'
  );
  assert.equal(meta.signatoryCommonName, 'Dir. Elena Santos');
  assert.equal(meta.isSimulated, true);
  assert.equal(meta.byteRangeValid, true);
  assert.equal(meta.sha256Hash.length, 64);
});
