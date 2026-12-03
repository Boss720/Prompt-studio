import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import OpenAI from 'openai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const KADO_BASE_URL = 'https://api.kado.so/v1';
const KADO_STANDARD_MODEL = 'kado';
const KADO_OVERFLOW_MODEL = 'kado-overflow';
const DEFAULT_KADO_MODEL = process.env.KADO_MODEL?.trim() || KADO_STANDARD_MODEL;
const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB Kado payload cap
const OVERFLOW_TOKEN_THRESHOLD = 64000; // Kado auto-routes >64,000 input tokens to kado-overflow

interface KadoMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface KadoProxyBody {
  model?: string;
  messages?: KadoMessage[];
  safety_identifier?: string;
  stream?: boolean;
  temperature?: number;
  max_tokens?: number;
  autoOverflowFallback?: boolean;
}

function redactSecrets(text: string): string {
  return text
    .replace(/kado_live_[A-Za-z0-9_-]+/g, '[REDACTED_KADO_KEY]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[REDACTED]');
}

function createKadoClient(): OpenAI | null {
  const apiKey = process.env.KADO_API_KEY?.trim();
  if (!apiKey) return null;
  return new OpenAI({
    apiKey,
    baseURL: KADO_BASE_URL,
  });
}

function validateMessages(messages: unknown): messages is KadoMessage[] {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 64) {
    return false;
  }
  return messages.every(
    (m) =>
      m &&
      typeof m === 'object' &&
      (m.role === 'system' || m.role === 'user' || m.role === 'assistant') &&
      typeof m.content === 'string'
  );
}

function estimateInputTokens(messages: KadoMessage[]): number {
  let chars = 0;
  for (const m of messages) {
    chars += m.content.length;
  }
  return Math.ceil(chars / 4);
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;

  // Allow slightly above 2 MiB so we return an explicit 413 message for oversized prompts
  app.use(express.json({ limit: '2.5mb' }));

  app.use(
    (
      err: { status?: number; type?: string } | null,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err && (err.type === 'entity.too.large' || err.status === 413)) {
        res.status(413).json({
          error:
            'Prompt payload exceeds Kado API 2 MiB size limit. Shorten the prompt and try again.',
        });
        return;
      }
      next(err);
    }
  );

  const apiRouter = express.Router();

  apiRouter.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasServerKadoKey: Boolean(process.env.KADO_API_KEY?.trim()),
      defaultModel: DEFAULT_KADO_MODEL,
      overflowModel: KADO_OVERFLOW_MODEL,
      baseURL: KADO_BASE_URL,
    });
  });

  /**
   * Server-side Kado OpenAI SDK route (https://kado.so/docs/guides/openai-sdk & /docs/products/llm).
   * Supports both Standard (`kado`) and Overflow (`kado-overflow`) tiers, plus automatic
   * overflow routing for >64,000 input tokens or capacity/rate-limit fallback when enabled.
   */
  apiRouter.post('/api/kado/chat/completions', async (req, res) => {
    const body = req.body as KadoProxyBody;
    if (!body || typeof body !== 'object' || !validateMessages(body.messages)) {
      res.status(400).json({ error: 'Invalid request: a non-empty messages array is required.' });
      return;
    }

    const serializedSize = Buffer.byteLength(JSON.stringify(body), 'utf8');
    if (serializedSize > MAX_PAYLOAD_BYTES) {
      res.status(413).json({
        error: 'Prompt exceeds Kado API 2 MiB size limit. Please reduce the prompt size and retry.',
      });
      return;
    }

    const client = createKadoClient();
    if (!client) {
      res.status(401).json({
        error:
          'Kado API key is not configured on the server. Set KADO_API_KEY in your environment secrets to enable automatic prompt enhancement.',
      });
      return;
    }

    const requestedModel =
      typeof body.model === 'string' && body.model.trim()
        ? body.model.trim().slice(0, 128)
        : DEFAULT_KADO_MODEL;

    const autoOverflowFallback = body.autoOverflowFallback !== false;
    const estimatedTokens = estimateInputTokens(body.messages);

    let targetModel = requestedModel;
    let usedOverflowFallback = false;

    // Proactively route >64,000 input token prompts to kado-overflow when on standard kado tier
    if (
      requestedModel === KADO_STANDARD_MODEL &&
      autoOverflowFallback &&
      estimatedTokens > OVERFLOW_TOKEN_THRESHOLD
    ) {
      targetModel = KADO_OVERFLOW_MODEL;
      usedOverflowFallback = true;
    }

    const safetyIdentifier =
      typeof body.safety_identifier === 'string' &&
      /^usr_[a-zA-Z0-9_-]{8,128}$/.test(body.safety_identifier)
        ? body.safety_identifier
        : undefined;

    const temperature =
      typeof body.temperature === 'number' && Number.isFinite(body.temperature)
        ? Math.min(2, Math.max(0, body.temperature))
        : undefined;

    const maxTokens =
      typeof body.max_tokens === 'number' && Number.isFinite(body.max_tokens)
        ? Math.min(32768, Math.max(1, Math.floor(body.max_tokens)))
        : undefined;

    const extraHeaders: Record<string, string> = {};
    const webSearchHeader = req.header('x-kado-web-search');
    if (webSearchHeader && webSearchHeader.toLowerCase() === 'off') {
      extraHeaders['x-kado-web-search'] = 'off';
    }

    const controller = new AbortController();
    const handleClientClose = () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    res.on('close', handleClientClose);

    const requestOptions = {
      headers: Object.keys(extraHeaders).length > 0 ? extraHeaders : undefined,
      signal: controller.signal,
    };

    const createCompletion = async (modelId: string, streamMode: boolean) => {
      const baseParams = {
        model: modelId,
        messages: body.messages!,
        ...(safetyIdentifier ? { safety_identifier: safetyIdentifier } : {}),
        ...(temperature !== undefined ? { temperature } : {}),
        ...(maxTokens !== undefined ? { max_tokens: maxTokens } : {}),
      };

      if (streamMode) {
        return client.chat.completions.create(
          { ...baseParams, stream: true },
          requestOptions
        );
      }
      return client.chat.completions.create(
        { ...baseParams, stream: false },
        requestOptions
      );
    };

    const executeWithOverflowFallback = async <T,>(
      runner: (modelId: string) => Promise<T>
    ): Promise<T> => {
      try {
        return await runner(targetModel);
      } catch (err: unknown) {
        const isOverflowEligibleError =
          err instanceof OpenAI.APIError && (err.status === 429 || err.status === 503);

        if (
          isOverflowEligibleError &&
          autoOverflowFallback &&
          targetModel === KADO_STANDARD_MODEL &&
          !controller.signal.aborted
        ) {
          targetModel = KADO_OVERFLOW_MODEL;
          usedOverflowFallback = true;
          return await runner(KADO_OVERFLOW_MODEL);
        }
        throw err;
      }
    };

    try {
      if (body.stream) {
        const stream = await executeWithOverflowFallback((m) =>
          createCompletion(m, true) as Promise<
            AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk>
          >
        );

        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.setHeader('x-kado-resolved-model', targetModel);
        if (usedOverflowFallback) {
          res.setHeader('x-kado-overflow-fallback', 'true');
        }
        res.flushHeaders();

        for await (const chunk of stream) {
          if (controller.signal.aborted || res.writableEnded) break;
          res.write(`data: ${JSON.stringify(chunk)}\n\n`);
        }

        if (!res.writableEnded) {
          res.write('data: [DONE]\n\n');
          res.end();
        }
        return;
      }

      const completion = await executeWithOverflowFallback((m) =>
        createCompletion(m, false) as Promise<OpenAI.Chat.Completions.ChatCompletion>
      );

      res.setHeader('x-kado-resolved-model', completion.model || targetModel);
      if (usedOverflowFallback) {
        res.setHeader('x-kado-overflow-fallback', 'true');
      }
      res.status(200).json(completion);
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        if (!res.writableEnded) res.end();
        return;
      }

      if (res.headersSent) {
        if (!res.writableEnded) {
          const safeMsg =
            err instanceof Error ? redactSecrets(err.message).slice(0, 300) : 'Streaming error';
          res.write(`data: ${JSON.stringify({ error: { message: safeMsg } })}\n\n`);
          res.end();
        }
        return;
      }

      if (err instanceof OpenAI.APIError) {
        const status = err.status ?? 502;
        const safeDetail = redactSecrets(err.message || '').slice(0, 400);

        if (status === 401) {
          res.status(401).json({
            error:
              safeDetail ||
              'Server KADO_API_KEY was rejected by Kado. Please verify the key in your environment secrets.',
          });
          return;
        }
        if (status === 413) {
          res.status(413).json({
            error: safeDetail || 'Prompt exceeds Kado API 2 MiB size limit.',
          });
          return;
        }
        if (status === 429) {
          const retryAfter = err.headers?.get?.('retry-after');
          if (retryAfter) {
            res.setHeader('Retry-After', retryAfter);
          }
          res.status(429).json({
            error:
              safeDetail ||
              'Kado API rate limit or daily fair-use cap reached. Wait a moment or try the kado-overflow model tier.',
          });
          return;
        }

        res.status(status >= 400 && status < 600 ? status : 502).json({
          error: safeDetail || `Kado API returned HTTP ${status}.`,
        });
        return;
      }

      const msg =
        err instanceof Error
          ? redactSecrets(err.message)
          : 'Network failure contacting Kado API.';
      res.status(502).json({
        error: `Could not connect to Kado API (api.kado.so): ${msg}`,
      });
    } finally {
      res.off('close', handleClientClose);
    }
  });

  const rawBasePath = (process.env.APP_BASE_PATH || '/promptstudio').trim();
  const normalizedBasePath =
    rawBasePath && rawBasePath !== '/' ? `/${rawBasePath.replace(/^\/+|\/+$/g, '')}` : '';

  app.use('/', apiRouter);
  if (normalizedBasePath) {
    app.use(normalizedBasePath, apiRouter);
  }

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
    if (normalizedBasePath) {
      app.use(normalizedBasePath, express.static(distDir));
      app.get([normalizedBasePath, `${normalizedBasePath}/*`], (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Prompt Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error(
    'Failed to start Prompt Studio server:',
    err instanceof Error ? err.message : err
  );
  process.exit(1);
});
