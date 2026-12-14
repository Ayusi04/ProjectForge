import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  getProviderCatalogWithStatus,
  streamAICodingResponse,
  type ChatHistoryTurn,
  type ProjectFileContext,
} from './server/aiProviders.ts';
import { bundleProjectPreview, type PreviewInputFile } from './server/previewBundler.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/ai/providers', (_req, res) => {
    res.json({ providers: getProviderCatalogWithStatus() });
  });

  app.post('/api/ai/chat', async (req, res) => {
    const body = req.body as {
      modelId?: string;
      prompt?: string;
      mode?: 'scaffold' | 'edit';
      projectName?: string;
      framework?: string;
      files?: ProjectFileContext[];
      history?: ChatHistoryTurn[];
    };

    if (!body?.prompt?.trim() || !body?.modelId) {
      res.status(400).json({ error: 'Both modelId and prompt are required.' });
      return;
    }

    const abortController = new AbortController();
    req.on('close', () => {
      abortController.abort();
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      await streamAICodingResponse({
        modelId: body.modelId,
        prompt: body.prompt.trim(),
        mode: body.mode === 'edit' ? 'edit' : 'scaffold',
        projectName: body.projectName || 'Workspace Project',
        framework: body.framework || 'React + Vite',
        files: Array.isArray(body.files) ? body.files : [],
        history: Array.isArray(body.history) ? body.history : [],
        signal: abortController.signal,
        onTextChunk: (delta) => {
          sendEvent('chunk', { delta });
        },
      });
      sendEvent('done', { ok: true });
      res.end();
    } catch (err) {
      const errObj = err as Error & { code?: string; status?: number; provider?: string; envVar?: string };
      if (!abortController.signal.aborted) {
        sendEvent('error', {
          message: errObj.message || 'AI generation failed.',
          code: errObj.code || 'PROVIDER_ERROR',
          provider: errObj.provider,
          envVar: errObj.envVar,
        });
      }
      res.end();
    }
  });

  app.post('/api/preview/bundle', async (req, res) => {
    const body = req.body as { files?: PreviewInputFile[] };
    if (!body || !Array.isArray(body.files)) {
      res.status(400).json({ ok: false, error: 'Missing workspace files array.' });
      return;
    }
    const result = await bundleProjectPreview(body.files);
    res.status(result.ok ? 200 : 422).json(result);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ProjectForge AI server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ProjectForge AI server:', err);
  process.exit(1);
});
