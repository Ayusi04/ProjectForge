import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const MONACO_MIME_TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function resolveMonacoAssetPath(monacoVsDir: string, requestUrl: string): string | null {
  const pathname = (requestUrl || '').split('?')[0] ?? '';
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const relative = decoded.replace(/^\/+/, '');
  if (!relative || relative.includes('\0')) return null;
  const resolved = path.resolve(monacoVsDir, relative);
  if (resolved !== monacoVsDir && !resolved.startsWith(monacoVsDir + path.sep)) {
    return null;
  }
  return resolved;
}

function selfHostedMonacoPlugin() {
  const monacoVsDir = path.resolve(__dirname, 'node_modules/monaco-editor/min/vs');

  return {
    name: 'self-hosted-monaco-assets',
    configureServer(server: {
      middlewares: {
        use: (
          route: string,
          handler: (
            req: { method?: string; url?: string },
            res: {
              statusCode: number;
              setHeader: (name: string, value: string) => void;
              end: (body?: string) => void;
            },
            next: () => void
          ) => void
        ) => void;
      };
    }): void {
      server.middlewares.use('/monaco/vs', (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          next();
          return;
        }
        const resolved = resolveMonacoAssetPath(monacoVsDir, req.url ?? '');
        if (!resolved) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('Monaco asset not found.');
          return;
        }
        let stat: fs.Stats;
        try {
          stat = fs.statSync(resolved);
        } catch {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('Monaco asset not found.');
          return;
        }
        if (!stat.isFile()) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('Monaco asset not found.');
          return;
        }
        const ext = path.extname(resolved).toLowerCase();
        res.statusCode = 200;
        res.setHeader('Content-Type', MONACO_MIME_TYPES[ext] ?? 'application/octet-stream');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(resolved).pipe(res as unknown as NodeJS.WritableStream);
      });
    },
    closeBundle(error?: Error): void {
      if (error) {
        return;
      }
      if (!fs.existsSync(monacoVsDir)) {
        throw new Error(`Missing Monaco assets directory: ${monacoVsDir}`);
      }
      const distMonacoVs = path.resolve(__dirname, 'dist/monaco/vs');
      fs.rmSync(distMonacoVs, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(distMonacoVs), { recursive: true });
      fs.cpSync(monacoVsDir, distMonacoVs, { recursive: true, force: true });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      selfHostedMonacoPlugin(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
