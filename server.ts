import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { buildDocumentBrief, type CustodyBriefInput } from './src/lib/custodyBrief.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function generateBriefWithOptionalLlm(
  payload: CustodyBriefInput
): Promise<ReturnType<typeof buildDocumentBrief> | null> {
  const apiUrl = process.env.LLM_API_URL?.trim();
  const apiKey = process.env.LLM_API_KEY?.trim();
  const model = process.env.LLM_MODEL?.trim();

  if (!apiUrl || !apiKey || !model) {
    return null;
  }

  const custodySummary =
    Array.isArray(payload.custodyLogs) && payload.custodyLogs.length > 0
      ? payload.custodyLogs
          .map(
            (log, idx) =>
              `${idx + 1}. [${log.actionStatus}] ${log.recipientOffice} (Received by ${log.receivingPerson} on ${log.receivedAt})${log.remarks ? ` — ${log.remarks}` : ''}`
          )
          .join('\n')
      : 'No custody handoff logs recorded yet.';

  const userPrompt = [
    `Analyze this Philippine government document record in VeriCustody:`,
    `Tracking ID: ${payload.trackingId}`,
    `Title: ${payload.title}`,
    `Reference/Control Number: ${payload.referenceNumber || 'N/A'}`,
    `Document Type: ${payload.documentType || 'Document'}`,
    `Issuing Office: ${payload.issuingOffice || 'Government Office'}`,
    `Designated Signatory: ${payload.designatedSignatory || 'N/A'}`,
    `Assigned Person in Charge: ${payload.personInCharge || 'Unassigned'}`,
    `Privacy Mode: ${payload.privacyMode || 'PUBLIC'}`,
    `Lifecycle Status: ${payload.status || 'DRAFT_STAMPED'}`,
    `Custody Trail:\n${custodySummary}`,
    payload.question
      ? `\nSpecific Staff Request / Question: ${String(payload.question)}`
      : `\nReturn JSON with keys: summary, complianceCheck, nextRecommendedAction, draftRoutingNote.`,
  ].join('\n');

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a Philippine public-sector records management and compliance assistant for VeriCustody. Return strict JSON with keys: summary, complianceCheck, nextRecommendedAction, draftRoutingNote, grounded only in the provided record and aligned with R.A. 8792 and R.A. 10173.',
        },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    return null;
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) {
    return null;
  }

  const parsed = JSON.parse(content) as Partial<ReturnType<typeof buildDocumentBrief>>;
  if (
    parsed.summary &&
    parsed.complianceCheck &&
    parsed.nextRecommendedAction &&
    parsed.draftRoutingNote
  ) {
    return {
      summary: parsed.summary,
      complianceCheck: parsed.complianceCheck,
      nextRecommendedAction: parsed.nextRecommendedAction,
      draftRoutingNote: parsed.draftRoutingNote,
    };
  }

  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/ai/analyze-document', async (req, res) => {
    try {
      const body = (req.body ?? {}) as CustodyBriefInput;

      if (!body.title || !body.trackingId) {
        res.status(400).json({ error: 'Document title and trackingId are required.' });
        return;
      }

      let result = null;
      try {
        result = await generateBriefWithOptionalLlm(body);
      } catch {
        result = null;
      }

      res.json(result ?? buildDocumentBrief(body));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate document brief.';
      res.status(500).json({ error: message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VeriCustody server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
