import type { Project, ProjectFramework } from '../types';
import { createFileObject, formatTimestampNow } from './fileService';
import { createVersionSnapshot } from './versionService';

export function buildNewProject(input: {
  name: string;
  description: string;
  framework: ProjectFramework;
  previewVariant?: Project['previewVariant'];
}): Project {
  const cleanName = input.name.trim() || 'Untitled Workspace';
  const slug =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'untitled-project';
  const id = `proj_${Date.now()}`;

  const isNodeOnly = input.framework === 'Node.js';

  const entryFile = isNodeOnly
    ? createFileObject(
        'src/index.js',
        `import http from 'node:http';

const PORT = Number(process.env.PORT || 3000);
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ service: ${JSON.stringify(cleanName)}, status: 'ok', path: req.url }));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('${cleanName} listening on port ' + PORT);
});`
      )
    : createFileObject(
        'src/App.tsx',
        `export default function App() {
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <div className="max-w-4xl mx-auto space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight">${cleanName}</h1>
        <p className="text-sm text-zinc-400">
          ${input.description.trim() || 'Workspace initialized. Prompt the AI builder to scaffold components and pages.'}
        </p>
      </div>
    </main>
  );
}`
      );

  const cssFile = createFileObject(
    'src/styles/globals.css',
    `@import "tailwindcss";\n\nbody {\n  background: #09090b;\n  color: #f4f4f5;\n}`
  );

  const pkgFile = createFileObject(
    'package.json',
    JSON.stringify(
      {
        name: slug,
        version: '0.1.0',
        private: true,
        type: 'module',
        scripts: isNodeOnly
          ? { dev: 'node src/index.js', start: 'node src/index.js' }
          : { dev: 'vite --port 3000', build: 'vite build' },
        dependencies: isNodeOnly
          ? {}
          : {
              react: '^19.0.1',
              'react-dom': '^19.0.1',
              'lucide-react': '^0.546.0',
            },
      },
      null,
      2
    )
  );

  const initialFiles = isNodeOnly ? [entryFile, pkgFile] : [entryFile, cssFile, pkgFile];

  return {
    id,
    name: cleanName,
    slug,
    description:
      input.description.trim() || 'Full-stack workspace scaffolded with ProjectForge AI.',
    framework: input.framework,
    status: 'Draft',
    updatedAt: 'Just now',
    previewUrl: `https://${slug}.preview.projectforge.dev`,
    branch: 'main',
    repoName: `northstar/${slug}`,
    folders: ['src', 'src/styles'],
    files: initialFiles,
    messages: [
      {
        id: `msg_${Date.now()}`,
        role: 'assistant',
        timestamp: formatTimestampNow(),
        content: `Initialized "${cleanName}" (${input.framework}). Ask me to generate pages, components, or modify existing files.`,
      },
    ],
    versions: [
      createVersionSnapshot({
        label: 'v1.0 Initial Scaffold',
        summary: 'Created initial workspace starter files',
        files: initialFiles,
        modifiedFiles: initialFiles.map((f) => f.path),
      }),
    ],
    previewVariant: input.previewVariant ?? 'custom',
  };
}
