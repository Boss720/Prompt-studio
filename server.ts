import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_GEMINI_MODEL,
  handleAIRequest,
  streamPlaygroundRun,
  type AIRequestPayload,
} from './server/aiProviders';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasDefaultGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      defaultModel: DEFAULT_GEMINI_MODEL,
    });
  });

  app.post('/api/ai', async (req, res) => {
    try {
      const payload = req.body as AIRequestPayload;
      if (!payload || typeof payload !== 'object') {
        res.status(400).json({ error: 'Invalid request payload.' });
        return;
      }
      const result = await handleAIRequest(payload);
      res.json(result);
    } catch (err: unknown) {
      const message = formatSafeErrorMessage(err);
      const statusCode = inferStatusCode(message);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/ai/stream', async (req, res) => {
    const payload = req.body as AIRequestPayload;
    if (!payload || typeof payload !== 'object') {
      res.status(400).json({ error: 'Invalid request payload.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    try {
      const result = await streamPlaygroundRun(payload, (chunkText) => {
        res.write(`data: ${JSON.stringify({ type: 'chunk', text: chunkText })}\n\n`);
      });
      res.write(`data: ${JSON.stringify({ type: 'done', meta: result })}\n\n`);
      res.end();
    } catch (err: unknown) {
      const message = formatSafeErrorMessage(err);
      res.write(`data: ${JSON.stringify({ type: 'error', error: message })}\n\n`);
      res.end();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Prompt Studio server listening on http://localhost:${PORT}`);
  });
}

function formatSafeErrorMessage(err: unknown): string {
  let raw = err instanceof Error ? err.message : 'Unexpected server error.';

  // Extract readable message when SDK serializes JSON error envelope
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number }; message?: string };
      if (parsed?.error?.message) {
        raw = parsed.error.message;
      } else if (parsed?.message) {
        raw = parsed.message;
      }
    } catch {
      // Keep raw string if not valid JSON
    }
  }

  // Never echo back raw bearer tokens or API key prefixes if an upstream error included one
  const redacted = raw.replace(/(AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z_-]{16,})/g, '[REDACTED_KEY]');
  if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(redacted)) {
    return 'Gemini API key was rejected. Check your key in Settings > Secrets or your BYOK configuration.';
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(redacted)) {
    return 'API quota or rate limit reached (429). Please wait a moment or check your API plan.';
  }
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(redacted)) {
    return 'The AI model is temporarily experiencing high demand (503). Please retry in a few seconds or switch models in API Settings.';
  }
  return redacted;
}

function inferStatusCode(message: string): number {
  if (/authentication failed|rejected|API key is required|Missing Gemini API key/i.test(message)) {
    return 401;
  }
  if (/429|rate limit|quota/i.test(message)) {
    return 429;
  }
  if (/503|high demand|overloaded|unavailable/i.test(message)) {
    return 503;
  }
  if (/required|invalid|not permitted|must use HTTPS|Write a prompt|Enter a prompt|Provide a prompt/i.test(message)) {
    return 400;
  }
  return 500;
}

startServer().catch((err) => {
  console.error('Failed to start Prompt Studio server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
