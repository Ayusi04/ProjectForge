import 'dotenv/config';
import express from 'express';
import path from 'path';
import {
  DEFAULT_AI_MODEL_ID,
  getProviderCatalogWithStatus,
  streamAICodingResponse,
  type ChatHistoryTurn,
  type ProjectFileContext,
} from './server/aiProviders.ts';
import {
  getCloudProvidersStatus,
  getWorkspaceSnapshot,
  runCloudCommandStream,
  startCloudDevServer,
  startCloudWorkspace,
  stopCloudWorkspace,
  syncCloudWorkspaceFiles,
  type CloudFileInput,
  type CloudProviderId,
} from './server/cloudProviders.ts';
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
    res.json({
      defaultProvider: 'gemini',
      defaultModelId: DEFAULT_AI_MODEL_ID,
      providers: getProviderCatalogWithStatus(),
    });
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
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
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

  // --- Cloud Execution Engine Routes ---

  app.get('/api/cloud/providers', (_req, res) => {
    const providers = getCloudProvidersStatus();
    res.json({
      configured: providers.some((p) => p.configured),
      providers,
    });
  });

  app.get('/api/cloud/workspaces/:projectId', (req, res) => {
    const snapshot = getWorkspaceSnapshot(req.params.projectId);
    res.json({ workspace: snapshot });
  });

  app.post('/api/cloud/workspaces/start', async (req, res) => {
    const body = req.body as {
      projectId?: string;
      projectName?: string;
      framework?: string;
      providerId?: CloudProviderId;
      files?: CloudFileInput[];
    };

    if (!body?.projectId || !Array.isArray(body.files)) {
      res.status(400).json({ error: 'projectId and files are required.' });
      return;
    }

    try {
      const workspace = await startCloudWorkspace({
        projectId: body.projectId,
        projectName: body.projectName || 'Workspace',
        framework: body.framework || 'React + Vite',
        providerId: body.providerId === 'daytona' ? 'daytona' : 'e2b',
        files: body.files,
      });
      res.json({ workspace });
    } catch (err) {
      const errObj = err as Error & { code?: string; status?: number; provider?: string; envVar?: string };
      res.status(errObj.status || 500).json({
        error: errObj.message,
        code: errObj.code || 'CLOUD_START_ERROR',
        provider: errObj.provider,
        envVar: errObj.envVar,
      });
    }
  });

  app.post('/api/cloud/workspaces/:projectId/stop', async (req, res) => {
    try {
      const workspace = await stopCloudWorkspace(req.params.projectId);
      res.json({ workspace });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to stop cloud workspace.',
      });
    }
  });

  app.post('/api/cloud/workspaces/:projectId/sync', async (req, res) => {
    const body = req.body as { files?: CloudFileInput[] };
    if (!body || !Array.isArray(body.files)) {
      res.status(400).json({ error: 'files array is required.' });
      return;
    }
    try {
      const result = await syncCloudWorkspaceFiles(req.params.projectId, body.files);
      res.json(result);
    } catch (err) {
      const errObj = err as Error & { code?: string; status?: number };
      res.status(errObj.status || 500).json({
        error: errObj.message,
        code: errObj.code,
      });
    }
  });

  app.post('/api/cloud/workspaces/:projectId/exec', async (req, res) => {
    const body = req.body as { command?: string; background?: boolean };
    if (!body?.command?.trim()) {
      res.status(400).json({ error: 'command is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await runCloudCommandStream({
        projectId: req.params.projectId,
        command: body.command.trim(),
        background: Boolean(body.background),
        onLog: (stream, line) => {
          sendEvent('log', { stream, line });
        },
      });
      sendEvent('done', { exitCode: result.exitCode });
      res.end();
    } catch (err) {
      const errObj = err as Error & { code?: string; envVar?: string };
      sendEvent('error', {
        message: errObj.message || 'Command execution failed.',
        code: errObj.code || 'EXEC_ERROR',
        envVar: errObj.envVar,
      });
      res.end();
    }
  });

  app.post('/api/cloud/workspaces/:projectId/dev-server', async (req, res) => {
    const body = req.body as { framework?: string };

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await startCloudDevServer({
        projectId: req.params.projectId,
        framework: body?.framework || 'React + Vite',
        onLog: (stream, line) => {
          sendEvent('log', { stream, line });
        },
      });
      sendEvent('done', { previewUrl: result.previewUrl });
      res.end();
    } catch (err) {
      const errObj = err as Error & { code?: string };
      sendEvent('error', {
        message: errObj.message || 'Failed to launch dev server.',
        code: errObj.code || 'DEV_SERVER_ERROR',
      });
      res.end();
    }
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
