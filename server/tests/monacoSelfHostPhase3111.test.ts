import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();

test('Phase 3.1.11: Monaco loader is centralized and initialized before App mounts', () => {
  const configPath = path.join(ROOT, 'src/config/monaco.ts');
  const mainPath = path.join(ROOT, 'src/main.tsx');
  assert.equal(fs.existsSync(configPath), true, 'src/config/monaco.ts must exist');

  const configSource = fs.readFileSync(configPath, 'utf8');
  assert.match(configSource, /export const MONACO_VS_PATH = '\/monaco\/vs';/);
  assert.match(configSource, /loader\.config\(\{\s*paths:\s*\{\s*vs:\s*MONACO_VS_PATH,?\s*\},?\s*\}\);/);
  assert.equal(configSource.includes('cdn.jsdelivr.net'), false);
  assert.equal(configSource.includes('0.55.1'), false);

  const mainSource = fs.readFileSync(mainPath, 'utf8');
  const monacoImportIdx = mainSource.indexOf("import './config/monaco'");
  const appImportIdx = mainSource.indexOf("import App from './App.tsx'");
  assert.ok(monacoImportIdx !== -1, 'src/main.tsx must import ./config/monaco');
  assert.ok(appImportIdx !== -1, 'src/main.tsx must import App');
  assert.ok(monacoImportIdx < appImportIdx, 'Monaco loader must be configured before App is imported');
});

test('Phase 3.1.11: Editor components preserve themes, languages, and shortcuts without duplicate loader config', () => {
  const rightCode = fs.readFileSync(
    path.join(ROOT, 'src/components/workspace/RightCodePanel.tsx'),
    'utf8'
  );
  const sqlEditor = fs.readFileSync(
    path.join(ROOT, 'src/components/database/SqlEditorPanel.tsx'),
    'utf8'
  );

  for (const [name, source] of [
    ['RightCodePanel.tsx', rightCode],
    ['SqlEditorPanel.tsx', sqlEditor],
  ] as const) {
    assert.equal(source.includes('loader.config'), false, `${name} must not duplicate loader.config`);
    assert.equal(source.includes('cdn.jsdelivr.net'), false, `${name} must not reference jsDelivr CDN`);
    assert.equal(source.includes('0.55.1'), false, `${name} must not reference Monaco 0.55.1`);
    assert.ok(source.includes('projectforge-midnight'), `${name} must preserve projectforge-midnight theme`);
  }

  for (const lang of ['typescript', 'javascript', 'css', 'json', 'sql', 'markdown', 'html']) {
    assert.ok(rightCode.includes(`'${lang}'`), `RightCodePanel must preserve ${lang} mapping`);
  }
  assert.ok(rightCode.includes('KeyMod.CtrlCmd | monaco.KeyCode.KeyS'), 'RightCodePanel must preserve Ctrl/Cmd+S shortcut');
  assert.ok(sqlEditor.includes('language="sql"'), 'SqlEditorPanel must preserve SQL highlighting');
});

test('Phase 3.1.11: SPA fallback routing excludes /monaco assets on Vercel and production Express', () => {
  const vercelJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')) as {
    rewrites?: Array<{ source: string; destination: string }>;
  };
  const spaRewrite = (vercelJson.rewrites ?? []).find((r) => r.destination === '/index.html');
  assert.ok(spaRewrite, 'vercel.json must keep SPA fallback rewrite');
  assert.ok(
    spaRewrite.source.includes('monaco/'),
    'vercel.json SPA fallback must exclude monaco/ so missing assets return 404'
  );

  const serverSource = fs.readFileSync(path.join(ROOT, 'server.ts'), 'utf8');
  const staticIdx = serverSource.indexOf('app.use(express.static(distDir))');
  const monaco404Idx = serverSource.indexOf("app.use('/monaco'");
  const catchAllIdx = serverSource.indexOf("app.get('*',", staticIdx);
  assert.ok(staticIdx !== -1 && monaco404Idx !== -1 && catchAllIdx !== -1);
  assert.ok(staticIdx < monaco404Idx && monaco404Idx < catchAllIdx, 'Express must return 404 for missing /monaco before SPA fallback');
});

test('Phase 3.1.11: Build copies Monaco 0.58.0 assets and language workers into dist/monaco/vs', () => {
  const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
    overrides?: Record<string, string>;
  };
  assert.equal(pkgJson.overrides?.dompurify, '^3.5.0');

  const monacoPkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'node_modules/monaco-editor/package.json'), 'utf8')
  ) as { version: string };
  assert.equal(monacoPkg.version, '0.58.0');

  const viteConfig = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.ok(viteConfig.includes('selfHostedMonacoPlugin'));
  assert.ok(viteConfig.includes('X-Content-Type-Options'));
  assert.ok(viteConfig.includes('dist/monaco/vs'));

  const distMonacoVs = path.join(ROOT, 'dist/monaco/vs');
  assert.equal(fs.existsSync(distMonacoVs), true, 'dist/monaco/vs must exist after production build');
  assert.equal(fs.existsSync(path.join(distMonacoVs, 'loader.js')), true);
  assert.equal(fs.existsSync(path.join(distMonacoVs, 'editor/editor.main.js')), true);
  assert.equal(fs.existsSync(path.join(distMonacoVs, 'editor/editor.main.css')), true);

  const workerAssetsDir = path.join(distMonacoVs, 'assets');
  const workerFiles = fs.readdirSync(workerAssetsDir);
  for (const prefix of ['editor.worker-', 'ts.worker-', 'json.worker-', 'css.worker-', 'html.worker-']) {
    assert.ok(
      workerFiles.some((f) => f.startsWith(prefix) && f.endsWith('.js')),
      `Missing worker asset starting with ${prefix}`
    );
  }
});

test('Phase 3.1.11: Built frontend configures /monaco/vs runtime path and does not inflate main bundle with Monaco', () => {
  const assetsDir = path.join(ROOT, 'dist/assets');
  const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
  assert.ok(jsFiles.length > 0, 'Production build JS bundle must exist');

  const combined = jsFiles.map((f) => fs.readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');
  assert.ok(combined.includes('/monaco/vs'), 'Production bundle must configure /monaco/vs');
  assert.equal(
    combined.includes('DOMPurify.version'),
    false,
    'Main bundle must keep Monaco lazy-loaded rather than statically bundling it'
  );
});
