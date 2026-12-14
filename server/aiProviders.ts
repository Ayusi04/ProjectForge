import { GoogleGenAI } from '@google/genai';

export type AIProviderId = 'gemini' | 'openai' | 'anthropic';

export const DEFAULT_AI_MODEL_ID = 'gemini-4-hydrogen';

export interface ProviderModelDefinition {
  id: string;
  name: string;
  provider: AIProviderId;
  providerLabel: string;
  description: string;
  contextWindow: string;
  envVarName: string;
  optional: boolean;
  isDefault?: boolean;
}

export const MODEL_CATALOG: ProviderModelDefinition[] = [
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    providerLabel: 'Google Gemini',
    description: 'Default AI provider · Fast full-stack React, TypeScript & UI synthesis',
    contextWindow: '1M tokens',
    envVarName: 'GEMINI_API_KEY',
    optional: false,
    isDefault: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    provider: 'gemini',
    providerLabel: 'Google Gemini',
    description: 'Ultra-low latency edits and small component tasks',
    contextWindow: '1M tokens',
    envVarName: 'GEMINI_API_KEY',
    optional: false,
  },
  {
    id: 'gpt-4.1',
    name: 'GPT-4.1',
    provider: 'openai',
    providerLabel: 'OpenAI',
    description: 'Optional integration · Multi-file code generation & refactoring',
    contextWindow: '1M tokens',
    envVarName: 'OPENAI_API_KEY',
    optional: true,
  },
  {
    id: 'gpt-4.1-mini',
    name: 'GPT-4.1 Mini',
    provider: 'openai',
    providerLabel: 'OpenAI',
    description: 'Optional integration · Rapid component edits & Tailwind styling',
    contextWindow: '1M tokens',
    envVarName: 'OPENAI_API_KEY',
    optional: true,
  },
  {
    id: 'claude-sonnet-4-20250514',
    name: 'Claude Sonnet 4',
    provider: 'anthropic',
    providerLabel: 'Anthropic',
    description: 'Optional integration · Structured frontend architecture & TypeScript',
    contextWindow: '200k tokens',
    envVarName: 'ANTHROPIC_API_KEY',
    optional: true,
  },
  {
    id: 'claude-3-7-sonnet-latest',
    name: 'Claude 3.7 Sonnet',
    provider: 'anthropic',
    providerLabel: 'Anthropic',
    description: 'Optional integration · Detailed reasoning & incremental diff editing',
    contextWindow: '200k tokens',
    envVarName: 'ANTHROPIC_API_KEY',
    optional: true,
  },
];

export function isProviderConfigured(provider: AIProviderId): boolean {
  if (provider === 'gemini') return Boolean(process.env.GEMINI_API_KEY?.trim());
  if (provider === 'openai') return Boolean(process.env.OPENAI_API_KEY?.trim());
  if (provider === 'anthropic') return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  return false;
}

export function getProviderCatalogWithStatus() {
  return MODEL_CATALOG.map((model) => ({
    ...model,
    configured: isProviderConfigured(model.provider),
  }));
}

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ProjectFileContext {
  path: string;
  language: string;
  content: string;
}

export interface StreamChatParams {
  modelId: string;
  prompt: string;
  mode: 'scaffold' | 'edit';
  projectName: string;
  framework: string;
  files: ProjectFileContext[];
  history: ChatHistoryTurn[];
  signal: AbortSignal;
  onTextChunk: (delta: string) => void;
}

function buildSystemInstruction(params: StreamChatParams): string {
  const fileManifest = params.files
    .map((f) => {
      const clipped =
        f.content.length > 6000
          ? `${f.content.slice(0, 6000)}\n// ... (truncated for context)`
          : f.content;
      return `--- FILE: ${f.path} (${f.language}) ---\n${clipped}`;
    })
    .join('\n\n');

  return [
    'You are the ProjectForge AI engineering engine inside an interactive React + TypeScript cloud IDE.',
    `Active project: "${params.projectName}" (${params.framework}).`,
    `Requested operation mode: ${params.mode === 'edit' ? 'INCREMENTAL EDIT MODE' : 'SCAFFOLD / FULL FEATURE GENERATION'}.`,
    '',
    'CRITICAL RULES FOR CODE GENERATION:',
    '1. Only reference browser-safe React (`react`, `react-dom`) and `lucide-react` icons in UI files, plus Tailwind CSS utility classes.',
    '2. Every React project must keep `src/App.tsx` exporting either `export default function App()` or `export function App()` so the preview bundler mounts it cleanly.',
    '3. In INCREMENTAL EDIT MODE, inspect the existing project files carefully, identify ONLY the relevant files that need changes, and do NOT regenerate untouched files.',
    '4. In SCAFFOLD mode, generate a complete, cohesive multi-file project (for example: `package.json`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/Hero.tsx`, `src/components/Pricing.tsx`, `src/pages/Dashboard.tsx`, `src/styles/globals.css`) with working interactive state.',
    '5. First, write a concise 2–4 sentence technical explanation / change summary for the developer.',
    '6. Whenever your response creates, modifies, or deletes project files, end your response with ONE fenced block labeled ```projectforge-changes containing valid JSON matching this exact schema:',
    '```projectforge-changes',
    '{',
    '  "mode": "edit" | "create",',
    '  "summary": "Short 1-sentence summary of the applied change",',
    '  "operations": [',
    '    {',
    '      "action": "upsert",',
    '      "path": "src/components/Navbar.tsx",',
    '      "language": "tsx",',
    '      "content": "full updated file contents here"',
    '    }',
    '  ]',
    '}',
    '```',
    'Supported `action` values: "upsert" (create or update file) and "delete" (remove file by path).',
    'Do not omit lines with `// ... existing code` inside `"content"`—always provide complete file contents for any file you upsert so the Monaco editor and preview bundler stay valid.',
    'If the user is only asking a conceptual question with no code changes needed, answer clearly in prose and omit the `projectforge-changes` block.',
    '',
    'CURRENT PROJECT FILES:',
    fileManifest || '(No files yet)',
  ].join('\n');
}

function buildConversationMessages(params: StreamChatParams): ChatHistoryTurn[] {
  const recent = params.history.slice(-8).map((m) => ({
    role: m.role,
    content: m.content.slice(0, 3000),
  }));
  return [...recent, { role: 'user', content: params.prompt }];
}

async function streamGemini(
  modelId: string,
  systemInstruction: string,
  messages: ChatHistoryTurn[],
  signal: AbortSignal,
  onTextChunk: (delta: string) => void
) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw Object.assign(
      new Error('Gemini credentials (GEMINI_API_KEY) are not configured on the server.'),
      { code: 'MISSING_API_KEY', status: 503, provider: 'gemini', envVar: 'GEMINI_API_KEY' }
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const stream = await ai.models.generateContentStream({
    model: modelId,
    contents,
    config: {
      systemInstruction,
    },
  });

  for await (const chunk of stream) {
    if (signal.aborted) break;
    if (chunk.text) {
      onTextChunk(chunk.text);
    }
  }
}

async function streamOpenAI(
  modelId: string,
  systemInstruction: string,
  messages: ChatHistoryTurn[],
  signal: AbortSignal,
  onTextChunk: (delta: string) => void
) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw Object.assign(
      new Error(
        'OpenAI is an optional integration and is not configured yet. Set OPENAI_API_KEY later to enable it, or switch to Gemini (default provider).'
      ),
      { code: 'PROVIDER_NOT_CONFIGURED', status: 503, provider: 'openai', envVar: 'OPENAI_API_KEY' }
    );
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelId,
      stream: true,
      messages: [
        { role: 'system', content: systemInstruction },
        ...messages,
      ],
    }),
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => response.statusText);
    throw Object.assign(new Error(`OpenAI API error (${response.status}): ${errText}`), {
      status: response.status,
      provider: 'openai',
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done || signal.aborted) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === '[DONE]') return;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: { delta?: { content?: string } }[];
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) onTextChunk(delta);
      } catch {
        // Ignore partial SSE JSON lines
      }
    }
  }
}

async function streamAnthropic(
  modelId: string,
  systemInstruction: string,
  messages: ChatHistoryTurn[],
  signal: AbortSignal,
  onTextChunk: (delta: string) => void
) {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw Object.assign(
      new Error(
        'Anthropic is an optional integration and is not configured yet. Set ANTHROPIC_API_KEY later to enable it, or switch to Gemini (default provider).'
      ),
      { code: 'PROVIDER_NOT_CONFIGURED', status: 503, provider: 'anthropic', envVar: 'ANTHROPIC_API_KEY' }
    );
  }

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: modelId,
      max_tokens: 8192,
      stream: true,
      system: systemInstruction,
      messages,
    }),
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => response.statusText);
    throw Object.assign(new Error(`Anthropic API error (${response.status}): ${errText}`), {
      status: response.status,
      provider: 'anthropic',
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done || signal.aborted) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      try {
        const parsed = JSON.parse(payload) as {
          type?: string;
          delta?: { type?: string; text?: string };
        };
        if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
          onTextChunk(parsed.delta.text);
        }
      } catch {
        // Ignore partial SSE lines
      }
    }
  }
}

export async function streamAICodingResponse(params: StreamChatParams): Promise<void> {
  const modelDef = MODEL_CATALOG.find((m) => m.id === params.modelId);
  if (!modelDef) {
    throw Object.assign(new Error(`Unsupported model "${params.modelId}".`), {
      status: 400,
      code: 'UNSUPPORTED_MODEL',
    });
  }

  const systemInstruction = buildSystemInstruction(params);
  const messages = buildConversationMessages(params);

  if (modelDef.provider === 'gemini') {
    return streamGemini(modelDef.id, systemInstruction, messages, params.signal, params.onTextChunk);
  }
  if (modelDef.provider === 'openai') {
    return streamOpenAI(modelDef.id, systemInstruction, messages, params.signal, params.onTextChunk);
  }
  return streamAnthropic(modelDef.id, systemInstruction, messages, params.signal, params.onTextChunk);
}
