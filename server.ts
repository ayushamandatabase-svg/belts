import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    priceListTitle: {
      type: 'string',
      description: 'Title or effective date printed on the price list, e.g. Hindon Premium V-Belt w.e.f. 01.04.2026',
    },
    items: {
      type: 'array',
      description: 'Every single size and price pair found in all sections and all columns of all pages.',
      items: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            description: 'Belt section/category uppercase letter or code, e.g. A, B, C, D, SPZ, SPA, SPB, SPC',
          },
          size: {
            type: 'string',
            description: 'Normalized size string with single space between category and number, e.g. A 53, B 100, C 100, D 800',
          },
          price: {
            type: 'number',
            nullable: true,
            description: 'Numeric list price in Rs. Set null ONLY if unreadable/blank.',
          },
          unclear: {
            type: 'boolean',
            description: 'True if marked with asterisk (*), smudged, blurry, or uncertain.',
          },
          rawText: {
            type: 'string',
            description: 'Raw text as printed if unclear or unreadable.',
          },
        },
        required: ['category', 'size', 'unclear'],
      },
    },
  },
  required: ['items'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/extract-rates', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured. Check your Settings > Secrets panel.',
        });
        return;
      }

      const { fileBase64, mimeType, fileName } = req.body ?? {};
      if (!fileBase64 || typeof fileBase64 !== 'string') {
        res.status(400).json({ error: 'Please upload a PDF or image file.' });
        return;
      }

      const safeMime =
        typeof mimeType === 'string' &&
        (mimeType === 'application/pdf' || mimeType.startsWith('image/'))
          ? mimeType
          : 'application/pdf';

      if (fileBase64.length > 22 * 1024 * 1024) {
        res.status(413).json({ error: 'File is too large. Please upload a file under 15 MB.' });
        return;
      }

      const contentType = safeMime === 'application/pdf' ? 'document' : 'image';

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are a precision data extractor for Indian industrial V-belt price lists. ' +
          'Extract EVERY single Size and Price pair from EVERY page, EVERY section (A, B, C, D, etc.), and EVERY column. ' +
          'Price lists often have 6 Size/Price pairs per horizontal row — read all columns completely without skipping any rows. ' +
          'Normalize size strings with a single space like "A 53", "B 100", "C 100", "D 800". ' +
          'If a price has an asterisk (*) or looks blurry/uncertain, still return your best numeric reading and set unclear: true with rawText. ' +
          'If a price is completely unreadable, set price: null, unclear: true, and include rawText.',
        input: [
          {
            type: contentType,
            mime_type: safeMime,
            data: fileBase64,
          },
          {
            type: 'text',
            text:
              `Extract every category, size, and list price from this price list file (${typeof fileName === 'string' ? fileName : 'price_list'}). ` +
              'Return JSON matching the requested schema. Do not omit any row or column.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EXTRACT_SCHEMA,
        },
        generation_config: {
          thinking_level: 'medium',
        },
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        res.status(502).json({
          error: 'Could not read structured rate data from the uploaded file. Please try a clearer PDF or image.',
        });
        return;
      }

      const parsed = JSON.parse(rawOutput);
      if (!parsed || !Array.isArray(parsed.items)) {
        res.status(502).json({
          error: 'Unexpected extraction result from the uploaded file.',
        });
        return;
      }

      const cleanedItems = parsed.items
        .map((row: Record<string, unknown>) => {
          const rawCategory = String(row.category ?? '').trim().toUpperCase();
          const rawSize = String(row.size ?? '').trim().toUpperCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
          const inferredCat = rawCategory || rawSize.split(' ')[0] || 'OTHER';
          const numMatch = rawSize.match(/^([A-Z]+)\s*([0-9.]+.*)$/);
          const normalizedSize = numMatch ? `${numMatch[1]} ${numMatch[2].trim()}` : rawSize;
          const numericPrice =
            row.price !== null && row.price !== undefined && Number.isFinite(Number(row.price)) && Number(row.price) >= 0
              ? Number(row.price)
              : null;

          return {
            category: inferredCat,
            size: normalizedSize,
            price: numericPrice,
            unclear: Boolean(row.unclear) || numericPrice === null,
            rawText: typeof row.rawText === 'string' ? row.rawText : undefined,
          };
        })
        .filter((r: { size: string }) => r.size.length > 0);

      res.json({
        priceListTitle:
          typeof parsed.priceListTitle === 'string' ? parsed.priceListTitle.trim() : '',
        items: cleanedItems,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to extract rates from file.';
      console.error('Rate extraction error:', msg);
      res.status(500).json({ error: msg });
    }
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MD SALES CORPORATION server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
