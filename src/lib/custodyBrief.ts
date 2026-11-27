export interface CustodyBriefInput {
  trackingId: string;
  title: string;
  referenceNumber?: string;
  documentType?: string;
  designatedSignatory?: string;
  issuingOffice?: string;
  privacyMode?: string;
  personInCharge?: string;
  status?: string;
  custodyLogs?: Array<{
    actionStatus?: string;
    recipientOffice?: string;
    receivingPerson?: string;
    receivedAt?: string;
    remarks?: string;
  }>;
  question?: string;
}

export interface CustodyBriefResult {
  summary: string;
  complianceCheck: string;
  nextRecommendedAction: string;
  draftRoutingNote: string;
}

export function buildDocumentBrief(input: CustodyBriefInput): CustodyBriefResult {
  const logs = Array.isArray(input.custodyLogs) ? input.custodyLogs : [];
  const latestLog = logs.length > 0 ? logs[logs.length - 1] : null;
  const office = input.issuingOffice || 'Issuing Office';
  const pic = input.personInCharge || 'Unassigned';
  const signatory = input.designatedSignatory || 'designated signatory';
  const docType = input.documentType || 'Document';
  const status = input.status || 'DRAFT_STAMPED';
  const privacy = input.privacyMode || 'PUBLIC';
  const refPart = input.referenceNumber ? ` (Ref: ${input.referenceNumber})` : '';

  const complianceCheck =
    status === 'VERIFIED_ACTIVE'
      ? `R.A. 8792 satisfied: PNPKI signature is verified and locked under ${signatory}. R.A. 10173 ${
          privacy === 'PIN_PROTECTED'
            ? 'safeguards enabled via 6-digit PIN redaction before public disclosure.'
            : 'public verification mode active with unit-only timeline attribution.'
        }`
      : status === 'HARDCOPY_ACTIVE'
      ? `Hardcopy Physical Track active under wet-ink signature of ${signatory}. R.A. 10173 ${
          privacy === 'PIN_PROTECTED'
            ? 'safeguards enabled via 6-digit PIN redaction before public disclosure.'
            : 'public QR sticker tracking active with unit-only timeline attribution.'
        }`
      : status === 'SUPERSEDED'
      ? `Document has been SUPERSEDED by a newer revision. External QR scanners are warned to switch to the active replacement version.`
      : `R.A. 8792 pending: Document is still in ${status} and awaits verified PNPKI signature upload before external release. R.A. 10173 mode is set to ${privacy}.`;

  let nextRecommendedAction = '';
  let draftRoutingNote = '';

  if (status === 'SUPERSEDED') {
    nextRecommendedAction = `Do not route or append new custody entries to this superseded copy. Refer recipients to the active revision.`;
    draftRoutingNote = `Superseded record (${input.trackingId}); superseded by revised issuance.`;
  } else if (status === 'DRAFT_STAMPED') {
    nextRecommendedAction = `Download the QR-stamped PDF, route to ${signatory} for PNPKI (.p12) signing, then upload the signed PDF in Stage 3 (Person in Charge: ${pic}).`;
    draftRoutingNote = `Endorsed for PNPKI digital signing by ${signatory} prior to official release under ${input.trackingId}.`;
  } else if (status === 'ARCHIVED') {
    nextRecommendedAction = `Record is archived. Retain the locked signed PDF and custody logbook proofs for audit inspection.`;
    draftRoutingNote = `Filed for permanent archival under ${input.trackingId}; chain-of-custody and PNPKI verification complete.`;
  } else if (!latestLog) {
    nextRecommendedAction =
      status === 'HARDCOPY_ACTIVE'
        ? `Print and attach the QR Routing Sticker to the physical folder, then encode the initial Stage 4 Chain-of-Custody dispatch entry once transmitted from ${office}.`
        : `PNPKI signature is verified and locked. Encode the initial Stage 4 Chain-of-Custody dispatch entry once transmitted from ${office}.`;
    draftRoutingNote = `${
      status === 'HARDCOPY_ACTIVE' ? 'Physical hardcopy' : 'Verified'
    } ${docType}${refPart} (${input.trackingId}) released from ${office} for official routing and receiving acknowledgment.`;
  } else {
    nextRecommendedAction = `Latest handoff recorded as ${latestLog.actionStatus || 'LOGGED'} to ${
      latestLog.recipientOffice || 'recipient unit'
    }. Confirm physical/digital receipt or append the next custody transfer when forwarded.`;
    draftRoutingNote = `Forwarded ${docType}${refPart} (${input.trackingId}) following ${
      latestLog.actionStatus || 'receipt'
    } by ${latestLog.recipientOffice || 'receiving unit'} for appropriate action.`;
  }

  let summary: string;
  const q = input.question?.trim();

  if (q) {
    const qLower = q.toLowerCase();
    if (qLower.includes('status') || qLower.includes('where') || qLower.includes('custody')) {
      summary = latestLog
        ? `${input.trackingId} ("${input.title}") is currently ${status}, with ${logs.length} custody event(s). Latest handoff: ${
            latestLog.actionStatus || 'LOGGED'
          } at ${latestLog.recipientOffice || 'recipient office'} (received by ${
            latestLog.receivingPerson || 'receiving officer'
          }).`
        : `${input.trackingId} ("${input.title}") is currently ${status} under ${pic}, with no Stage 4 custody handoffs recorded yet.`;
    } else if (qLower.includes('pin') || qLower.includes('privacy') || qLower.includes('10173')) {
      summary = `${input.trackingId} uses ${privacy} visibility. ${
        privacy === 'PIN_PROTECTED'
          ? 'External QR scanners must enter the 6-digit PIN printed beside the QR code before viewing the title, signatory, cryptographic details, or custody timeline.'
          : 'External QR scanners can view verification status, signatory, office, and sanitized unit-level custody entries without a PIN.'
      }`;
    } else if (qLower.includes('remark') || qLower.includes('note') || qLower.includes('forward') || qLower.includes('draft')) {
      summary = `Prepared a formal transmittal remark for ${input.trackingId} ("${input.title}") based on its ${status} status and ${logs.length} recorded custody entry/entries. You can apply the drafted remark below directly to Stage 4.`;
    } else {
      summary = `Regarding "${q}": ${docType} "${input.title}"${refPart} (${input.trackingId}) is in ${status} status, assigned to ${pic} at ${office}, with ${logs.length} custody handoff(s) logged.`;
    }
  } else {
    summary = latestLog
      ? `${docType} "${input.title}"${refPart} (${input.trackingId}) is ${status} under ${pic}. ${logs.length} custody handoff(s) logged; latest entry recorded ${
          latestLog.actionStatus || 'LOGGED'
        } at ${latestLog.recipientOffice || 'recipient unit'}.`
      : `${docType} "${input.title}"${refPart} (${input.trackingId}) is ${status} under ${pic} (${office}), designated for ${signatory}, with ${logs.length} custody handoffs recorded.`;
  }

  return {
    summary,
    complianceCheck,
    nextRecommendedAction,
    draftRoutingNote,
  };
}
