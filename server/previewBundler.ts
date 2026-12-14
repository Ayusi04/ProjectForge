import fs from 'fs';
import path from 'path';
import * as esbuild from 'esbuild';
import { compile as compileTailwind } from 'tailwindcss';

export interface PreviewInputFile {
  path: string;
  content: string;
}

export interface PreviewBundleResponse {
  ok: boolean;
  html?: string;
  entryPath?: string;
  error?: string;
  warnings?: string[];
}

let cachedVendorScript: string | null = null;
let cachedTailwindBase: string | null = null;

async function getVendorRuntimeScript(): Promise<string> {
  if (cachedVendorScript) return cachedVendorScript;

  const vendorEntry = `
    import * as React from 'react';
    import * as ReactDOM from 'react-dom';
    import * as ReactDOMClient from 'react-dom/client';
    import * as ReactJsxRuntime from 'react/jsx-runtime';
    import * as LucideReact from 'lucide-react';
    window.__PF_MODULES__ = {
      'react': React,
      'react-dom': ReactDOM,
      'react-dom/client': ReactDOMClient,
      'react/jsx-runtime': ReactJsxRuntime,
      'lucide-react': LucideReact,
    };
  `;

  const result = await esbuild.build({
    stdin: {
      contents: vendorEntry,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    minify: true,
    define: {
      'process.env.NODE_ENV': '"production"',
    },
  });

  cachedVendorScript = result.outputFiles[0]?.text ?? '';
  return cachedVendorScript;
}

function getTailwindIndexCss(): string {
  if (cachedTailwindBase) return cachedTailwindBase;
  const twPath = path.resolve(process.cwd(), 'node_modules/tailwindcss/index.css');
  cachedTailwindBase = fs.existsSync(twPath) ? fs.readFileSync(twPath, 'utf8') : '';
  return cachedTailwindBase;
}

function extractCandidateClasses(files: PreviewInputFile[]): string[] {
  const candidates = new Set<string>();
  const tokenRegex = /[a-zA-Z0-9_:[\]/.#%!-]+/g;

  for (const file of files) {
    if (!/\.(tsx|jsx|ts|js|html)$/.test(file.path)) continue;
    const matches = file.content.match(tokenRegex);
    if (matches) {
      for (const token of matches) {
        if (token.length <= 64) candidates.add(token);
      }
    }
  }
  return Array.from(candidates);
}

function normalizePath(p: string): string {
  return p.replace(/^\/+/, '').replace(/\\/g, '/');
}

function resolveVirtualImport(
  importer: string,
  specifier: string,
  fileMap: Map<string, string>
): string | null {
  if (!specifier.startsWith('.') && !specifier.startsWith('@/')) {
    return null;
  }

  let basePath: string;
  if (specifier.startsWith('@/')) {
    const clean = specifier.slice(2);
    basePath = clean.startsWith('src/') ? clean : `src/${clean}`;
  } else {
    const importerDir = importer.includes('/')
      ? importer.slice(0, importer.lastIndexOf('/'))
      : '';
    basePath = normalizePath(path.posix.join(importerDir, specifier));
  }

  const candidates = [
    basePath,
    `${basePath}.tsx`,
    `${basePath}.ts`,
    `${basePath}.jsx`,
    `${basePath}.js`,
    `${basePath}.css`,
    `${basePath}/index.tsx`,
    `${basePath}/index.ts`,
  ];

  for (const candidate of candidates) {
    if (fileMap.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

function findEntryFile(fileMap: Map<string, string>): string | null {
  const preferred = [
    'src/App.tsx',
    'src/app/page.tsx',
    'src/Dashboard.tsx',
    'src/main.tsx',
    'App.tsx',
  ];
  for (const candidate of preferred) {
    if (fileMap.has(candidate)) return candidate;
  }
  for (const key of fileMap.keys()) {
    if (/\.(tsx|jsx)$/.test(key)) return key;
  }
  return null;
}

export async function bundleProjectPreview(
  inputFiles: PreviewInputFile[]
): Promise<PreviewBundleResponse> {
  if (!Array.isArray(inputFiles) || inputFiles.length === 0) {
    return { ok: false, error: 'Project has no source files to preview.' };
  }

  if (inputFiles.length > 60) {
    return { ok: false, error: 'Preview bundler supports up to 60 workspace files.' };
  }

  const totalBytes = inputFiles.reduce((acc, f) => acc + (f.content?.length ?? 0), 0);
  if (totalBytes > 1024 * 1024) {
    return { ok: false, error: 'Workspace size exceeds the 1 MB browser preview bundle limit.' };
  }

  const fileMap = new Map<string, string>();
  const customCssParts: string[] = [];

  for (const file of inputFiles) {
    const cleanPath = normalizePath(file.path);
    fileMap.set(cleanPath, file.content ?? '');
    if (cleanPath.endsWith('.css')) {
      const stripped = (file.content ?? '')
        .replace(/@import\s+["']tailwindcss["'];?/g, '')
        .replace(/@custom-variant[^;]+;/g, '');
      customCssParts.push(stripped);
    }
  }

  const entryPath = findEntryFile(fileMap);
  if (!entryPath) {
    return {
      ok: false,
      error: 'No React entry component found (expected src/App.tsx or a .tsx component).',
    };
  }

  const vendorScript = await getVendorRuntimeScript();

  const virtualEntryCode = `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import * as RootModule from './${entryPath}';

    const RootComponent =
      RootModule.default ||
      RootModule.App ||
      RootModule.Dashboard ||
      RootModule.StorefrontPage ||
      Object.values(RootModule).find((v) => typeof v === 'function');

    class PreviewErrorBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }
      static getDerivedStateFromError(error) {
        return { error };
      }
      componentDidCatch(error) {
        window.parent.postMessage({ type: 'pf-preview-error', message: String(error?.message || error) }, '*');
      }
      render() {
        if (this.state.error) {
          return React.createElement(
            'div',
            { style: { padding: '24px', fontFamily: 'monospace', color: '#fda4af', background: '#18181b', minHeight: '100vh' } },
            React.createElement('strong', null, 'Preview Runtime Error: '),
            String(this.state.error?.message || this.state.error)
          );
        }
        return this.props.children;
      }
    }

    const rootEl = document.getElementById('root');
    if (!RootComponent) {
      window.parent.postMessage({ type: 'pf-preview-error', message: 'Entry file "${entryPath}" does not export a React component.' }, '*');
    } else {
      createRoot(rootEl).render(
        React.createElement(PreviewErrorBoundary, null, React.createElement(RootComponent))
      );
      window.parent.postMessage({ type: 'pf-preview-ready', entryPath: '${entryPath}' }, '*');
    }
  `;

  const ALLOWED_EXTERNALS = new Set([
    'react',
    'react-dom',
    'react-dom/client',
    'react/jsx-runtime',
    'lucide-react',
  ]);

  const virtualFsPlugin: esbuild.Plugin = {
    name: 'projectforge-virtual-fs',
    setup(build) {
      build.onResolve({ filter: /.*/ }, (args) => {
        if (args.path === '__pf_virtual_entry__') {
          return { path: '__pf_virtual_entry__', namespace: 'pf-entry' };
        }

        if (ALLOWED_EXTERNALS.has(args.path)) {
          return { path: args.path, namespace: 'pf-vendor' };
        }

        if (args.path.endsWith('.css')) {
          return { path: args.path, namespace: 'pf-css-noop' };
        }

        const importer = args.importer === '__pf_virtual_entry__' ? '' : args.importer;
        const resolved = resolveVirtualImport(importer, args.path, fileMap);
        if (resolved) {
          return { path: resolved, namespace: 'pf-vfs' };
        }

        return {
          errors: [
            {
              text: `Unsupported or missing module "${args.path}". The safe React preview sandbox currently supports local workspace files, React, and lucide-react.`,
            },
          ],
        };
      });

      build.onLoad({ filter: /.*/, namespace: 'pf-entry' }, () => ({
        contents: virtualEntryCode,
        loader: 'jsx',
      }));

      build.onLoad({ filter: /.*/, namespace: 'pf-vendor' }, (args) => ({
        contents: `module.exports = window.__PF_MODULES__[${JSON.stringify(args.path)}];`,
        loader: 'js',
      }));

      build.onLoad({ filter: /.*/, namespace: 'pf-css-noop' }, () => ({
        contents: '',
        loader: 'js',
      }));

      build.onLoad({ filter: /.*/, namespace: 'pf-vfs' }, (args) => {
        const content = fileMap.get(args.path) ?? '';
        let loader: esbuild.Loader = 'tsx';
        if (args.path.endsWith('.ts')) loader = 'ts';
        else if (args.path.endsWith('.jsx')) loader = 'jsx';
        else if (args.path.endsWith('.js')) loader = 'js';
        else if (args.path.endsWith('.json')) loader = 'json';
        return { contents: content, loader };
      });
    },
  };

  try {
    const [bundleResult, tailwindDesign] = await Promise.all([
      esbuild.build({
        entryPoints: ['__pf_virtual_entry__'],
        bundle: true,
        write: false,
        format: 'iife',
        platform: 'browser',
        jsx: 'automatic',
        plugins: [virtualFsPlugin],
      }),
      compileTailwind('@import "tailwindcss";', {
        loadStylesheet: async (id, base) => {
          if (id === 'tailwindcss') {
            return { path: 'tailwindcss/index.css', content: getTailwindIndexCss(), base: base || '/' };
          }
          return { path: id, content: '', base: base || '/' };
        },
      }),
    ]);

    const appScript = bundleResult.outputFiles[0]?.text ?? '';
    const compiledCss = tailwindDesign.build(extractCandidateClasses(inputFiles));

    const safeScript = (code: string) => code.replace(/<\/script>/gi, '<\\/script>');

    const html = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>${compiledCss}\n${customCssParts.join('\n')}</style>
  </head>
  <body class="bg-[#09090B] text-zinc-100 antialiased">
    <div id="root"></div>
    <script>
      window.addEventListener('error', function(e) {
        window.parent.postMessage({ type: 'pf-preview-error', message: e.message || 'Runtime error' }, '*');
      });
      window.addEventListener('unhandledrejection', function(e) {
        window.parent.postMessage({ type: 'pf-preview-error', message: String(e.reason?.message || e.reason || 'Unhandled promise rejection') }, '*');
      });
    </script>
    <script>${safeScript(vendorScript)}</script>
    <script>${safeScript(appScript)}</script>
  </body>
</html>`;

    return {
      ok: true,
      html,
      entryPath,
      warnings: bundleResult.warnings.map((w) => w.text),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to bundle preview.';
    return {
      ok: false,
      entryPath,
      error: message,
    };
  }
}
