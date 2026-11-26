import type { DocumentRecord } from '../types/document';

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function generateDocumentsCsv(documents: DocumentRecord[]): string {
  const headers = [
    'Tracking ID',
    'Reference Number',
    'Document Title',
    'Document Type',
    'Issuing Office',
    'Designated Signatory',
    'Person in Charge',
    'Privacy Mode',
    'Lifecycle Status',
    'Created At',
    'Custody Log Count',
    'Latest Custody Status',
    'Latest Recipient Office',
    'Latest Receiving Person',
    'Latest Custody Timestamp',
    'Latest Custody Remarks',
  ];

  const rows = documents.map((doc) => {
    const latestLog =
      doc.custodyLogs.length > 0
        ? doc.custodyLogs[doc.custodyLogs.length - 1]
        : undefined;

    return [
      doc.trackingId,
      doc.referenceNumber,
      doc.title,
      doc.documentType,
      doc.issuingOffice,
      doc.designatedSignatory,
      doc.personInCharge || doc.createdBy,
      doc.privacyMode,
      doc.status,
      doc.createdAt,
      doc.custodyLogs.length,
      latestLog ? latestLog.actionStatus : 'No Custody Logs Yet',
      latestLog ? latestLog.recipientOffice : '',
      latestLog ? latestLog.receivingPerson : '',
      latestLog ? latestLog.receivedAt : '',
      latestLog ? latestLog.remarks : '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}
