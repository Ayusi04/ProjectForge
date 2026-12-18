import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  SafeMarkdown,
  copyCodeToClipboard,
  formatCodeLanguageLabel,
  parseInlineMarkdown,
  parseMarkdownBlocks,
  sanitizeMarkdownUrl,
} from '../../src/components/workspace/SafeMarkdown';
import {
  computeRemainingCountdownSeconds,
  extractMessageMetadata,
  getErrorPresentation,
  shouldSubmitComposerKeyDown,
} from '../../src/components/workspace/aiChatHelpers';
import { LeftAIPanel, type LeftAIPanelProps } from '../../src/components/workspace/LeftAIPanel';
import type { AIModelOption, ChatMessage } from '../../src/types';

const SAMPLE_MODELS: AIModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    provider: 'gemini',
    providerLabel: 'Google Gemini',
    description: 'Fast multimodal generation',
    contextWindow: '1M',
    envVarName: 'GEMINI_API_KEY',
    configured: true,
    isDefault: true,
  },
  {
    id: 'gpt-4.1',
    name: 'GPT-4.1',
    provider: 'openai',
    providerLabel: 'OpenAI',
    description: 'Reasoning model',
    contextWindow: '128K',
    envVarName: 'OPENAI_API_KEY',
    configured: false,
    optional: true,
  },
];

function createPanelProps(overrides: Partial<LeftAIPanelProps> = {}): LeftAIPanelProps {
  return {
    projectName: 'Acme SaaS',
    messages: [],
    models: SAMPLE_MODELS,
    selectedModel: 'gemini-4-hydrogen',
    aiMode: 'edit',
    activeFilePath: 'src/App.tsx',
    isStreaming: false,
    onSelectModel: () => {},
    onChangeAiMode: () => {},
    onSendPrompt: () => {},
    onStopGeneration: () => {},
    onRegenerateMessage: () => {},
    onRetryMessage: () => {},
    onClearConversation: async () => ({ ok: true }),
    onApplyChanges: () => {},
    onRejectChanges: () => {},
    onOpenPricing: () => {},
    ...overrides,
  };
}

// ============================================================================
// 1. SAFE MARKDOWN RENDERING & XSS PROTECTION
// ============================================================================

test('SafeMarkdown parses and renders headings H1-H4, formatting, lists, blockquotes, inline code, code blocks, and safe links', () => {
  const markdown = [
    '# Heading One',
    '## Heading Two',
    '### Heading Three',
    '#### Heading Four',
    '',
    'Paragraph with **bold**, *italic*, ***both***, `inlineCode()`, and [Docs](https://example.com/docs?q=1).',
    '',
    '> Important architectural note',
    '> Second quote line',
    '',
    '- First bullet',
    '- Second bullet with **emphasis**',
    '',
    '1. Step one',
    '2. Step two',
    '',
    '```ts',
    'export function greet(name: string): string {',
    '  if (!name) {',
    '    return "Hello";',
    '  }',
    '  return `Hello, ${name}`;',
    '}',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(markdown);
  assert.equal(blocks.filter((b) => b.type === 'heading').length, 4);
  assert.equal(blocks.filter((b) => b.type === 'blockquote').length, 1);
  assert.equal(blocks.filter((b) => b.type === 'unordered_list').length, 1);
  assert.equal(blocks.filter((b) => b.type === 'ordered_list').length, 1);
  const codeBlock = blocks.find((b) => b.type === 'code');
  assert.ok(codeBlock && codeBlock.type === 'code');
  assert.equal(codeBlock.language, 'ts');
  assert.equal(codeBlock.unclosed, false);
  assert.ok(codeBlock.code.includes('    return "Hello";'), 'Code block must preserve indentation');

  const html = renderToStaticMarkup(React.createElement(SafeMarkdown, { content: markdown }));

  assert.ok(html.includes('<h1'), 'Should render H1');
  assert.ok(html.includes('<h2'), 'Should render H2');
  assert.ok(html.includes('<h3'), 'Should render H3');
  assert.ok(html.includes('<h4'), 'Should render H4');
  assert.ok(html.includes('<strong'), 'Should render bold');
  assert.ok(html.includes('<em'), 'Should render italic');
  assert.ok(html.includes('<code'), 'Should render inline code');
  assert.ok(html.includes('<blockquote'), 'Should render blockquote');
  assert.ok(html.includes('<ul'), 'Should render unordered list');
  assert.ok(html.includes('<ol'), 'Should render ordered list');
  assert.ok(html.includes('href="https://example.com/docs?q=1"'), 'Should render safe https link');
  assert.ok(html.includes('rel="noopener noreferrer nofollow"'), 'External links must include safe rel');
  assert.ok(html.includes('target="_blank"'), 'External links must open in a new tab');
  assert.ok(html.includes('TypeScript'), 'Should display formatted language label');
  assert.ok(html.includes('aria-label="Copy TypeScript code block"'), 'Should render accessible copy button');
  assert.ok(html.includes('overflow-x-auto'), 'Should enable horizontal scroll for long code lines');
  assert.ok(html.includes('whitespace-pre'), 'Should preserve whitespace and indentation');
});

test('SafeMarkdown handles streaming unclosed code fences cleanly', () => {
  const streamingMarkdown = 'Here is the patch:\n\n```sql\nSELECT id,\n  name\nFROM projects';
  const blocks = parseMarkdownBlocks(streamingMarkdown);
  const codeBlock = blocks.find((b) => b.type === 'code');
  assert.ok(codeBlock && codeBlock.type === 'code');
  assert.equal(codeBlock.unclosed, true);
  assert.equal(codeBlock.language, 'sql');
  assert.equal(codeBlock.code, 'SELECT id,\n  name\nFROM projects');

  const html = renderToStaticMarkup(React.createElement(SafeMarkdown, { content: streamingMarkdown }));
  assert.ok(html.includes('SQL · streaming'));
});

test('sanitizeMarkdownUrl blocks javascript:, data:, vbscript:, file:, protocol-relative, and control-char URLs', () => {
  assert.equal(sanitizeMarkdownUrl('https://projectforge.ai/docs'), 'https://projectforge.ai/docs');
  assert.equal(sanitizeMarkdownUrl('http://localhost:3000/api'), 'http://localhost:3000/api');
  assert.equal(sanitizeMarkdownUrl('mailto:support@projectforge.ai'), 'mailto:support@projectforge.ai');
  assert.equal(sanitizeMarkdownUrl('#section-1'), '#section-1');

  const dangerous = [
    'javascript:alert(1)',
    'JAVASCRIPT:void(0)',
    'java\u0009script:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    '//evil.example/phish',
    '',
    '   ',
  ];
  for (const url of dangerous) {
    assert.equal(sanitizeMarkdownUrl(url), null, `Expected unsafe URL to be rejected: ${JSON.stringify(url)}`);
  }

  const inlineNodes = parseInlineMarkdown('[Click me](javascript:alert(1))');
  assert.equal(inlineNodes.some((n) => n.type === 'link'), false);

  const html = renderToStaticMarkup(
    React.createElement(SafeMarkdown, {
      content:
        'Try [bad link](javascript:alert(1)) and <script>alert("xss")</script> and <img src=x onerror=alert(1)>',
    })
  );
  assert.ok(!html.includes('href="javascript:'), 'Must never render javascript: href');
  assert.ok(!html.includes('<script>'), 'Must escape raw script tags');
  assert.ok(!html.includes('<img '), 'Must escape raw img tags');
  assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
});

test('SafeMarkdown and LeftAIPanel contain zero dangerouslySetInnerHTML usage', () => {
  const safeMarkdownSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/workspace/SafeMarkdown.tsx'),
    'utf8'
  );
  const leftPanelSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/workspace/LeftAIPanel.tsx'),
    'utf8'
  );
  assert.equal(safeMarkdownSrc.includes('dangerouslySetInnerHTML'), false);
  assert.equal(leftPanelSrc.includes('dangerouslySetInnerHTML'), false);
});

// ============================================================================
// 2. CODE COPYING & LANGUAGE LABELS
// ============================================================================

test('copyCodeToClipboard copies exact multi-line indented code and handles failures gracefully', async () => {
  const snippet = 'function sum(a: number, b: number) {\n  return a + b;\n}';
  let written = '';
  const ok = await copyCodeToClipboard(snippet, {
    writeText: async (text: string) => {
      written = text;
    },
  });
  assert.equal(ok, true);
  assert.equal(written, snippet);

  const failed = await copyCodeToClipboard(snippet, {
    writeText: async () => {
      throw new Error('Clipboard permission denied');
    },
  });
  assert.equal(failed, false);

  assert.equal(formatCodeLanguageLabel('tsx'), 'TSX');
  assert.equal(formatCodeLanguageLabel('python'), 'Python');
  assert.equal(formatCodeLanguageLabel(''), 'Code');
});

// ============================================================================
// 3. KEYBOARD SHORTCUTS
// ============================================================================

test('shouldSubmitComposerKeyDown sends on Enter and inserts newline on Shift+Enter', () => {
  assert.equal(shouldSubmitComposerKeyDown({ key: 'Enter', shiftKey: false }), true);
  assert.equal(shouldSubmitComposerKeyDown({ key: 'Enter', shiftKey: true }), false);
  assert.equal(shouldSubmitComposerKeyDown({ key: 'Enter', shiftKey: false, altKey: true }), false);
  assert.equal(shouldSubmitComposerKeyDown({ key: 'Enter', shiftKey: false, isComposing: true }), false);
  assert.equal(shouldSubmitComposerKeyDown({ key: 'a', shiftKey: false }), false);
});

test('LeftAIPanel composer displays keyboard shortcut hint linked via aria-describedby', () => {
  const html = renderToStaticMarkup(React.createElement(LeftAIPanel, createPanelProps()));
  assert.ok(html.includes('id="pf-ai-composer-shortcut-hint"'));
  assert.ok(html.includes('aria-describedby="pf-ai-composer-shortcut-hint"'));
  assert.ok(html.includes('>Enter</kbd>'));
  assert.ok(html.includes('>Shift+Enter</kbd>'));
});

// ============================================================================
// 4. MESSAGE METADATA & ERROR STATES (NO FABRICATED DATA)
// ============================================================================

test('extractMessageMetadata returns real live/hydrated metrics and never fabricates missing values', () => {
  const liveMsg: ChatMessage = {
    id: 'msg-1',
    role: 'assistant',
    content: 'Done.',
    timestamp: '10:42 AM',
    modelId: 'gemini-4-hydrogen',
    usage: {
      inputTokens: 1200,
      outputTokens: 450,
      totalTokens: 1650,
      creditsUsed: 3,
      source: 'provider',
    },
  };
  const liveMeta = extractMessageMetadata(liveMsg, SAMPLE_MODELS);
  assert.equal(liveMeta.modelName, 'Gemini 4 Hydrogen');
  assert.equal(liveMeta.providerLabel, 'Google Gemini');
  assert.equal(liveMeta.inputTokens, 1200);
  assert.equal(liveMeta.outputTokens, 450);
  assert.equal(liveMeta.creditsUsed, 3);
  assert.equal(liveMeta.hasUsageMetrics, true);
  assert.equal(liveMeta.isEstimated, false);

  const hydratedMsg: ChatMessage = {
    id: 'msg-2',
    role: 'assistant',
    content: 'Reloaded from Supabase.',
    timestamp: '10:43 AM',
    modelId: 'claude-3-7-sonnet-latest',
    providerId: 'anthropic',
    tokensInput: 800,
    tokensOutput: 320,
    creditsUsed: 2,
  };
  const hydratedMeta = extractMessageMetadata(hydratedMsg, SAMPLE_MODELS);
  assert.equal(hydratedMeta.modelName, 'claude-3-7-sonnet-latest');
  assert.equal(hydratedMeta.providerLabel, 'Anthropic');
  assert.equal(hydratedMeta.inputTokens, 800);
  assert.equal(hydratedMeta.outputTokens, 320);
  assert.equal(hydratedMeta.creditsUsed, 2);
  assert.equal(hydratedMeta.hasUsageMetrics, true);

  const bareMsg: ChatMessage = {
    id: 'msg-3',
    role: 'assistant',
    content: 'No telemetry returned.',
    timestamp: '10:44 AM',
  };
  const bareMeta = extractMessageMetadata(bareMsg, SAMPLE_MODELS);
  assert.equal(bareMeta.modelName, undefined);
  assert.equal(bareMeta.providerLabel, undefined);
  assert.equal(bareMeta.inputTokens, undefined);
  assert.equal(bareMeta.outputTokens, undefined);
  assert.equal(bareMeta.creditsUsed, undefined);
  assert.equal(bareMeta.hasUsageMetrics, false);
});

test('error presentation and rate-limit countdown helpers classify error codes accurately', () => {
  const now = 1_700_000_000_000;
  assert.equal(computeRemainingCountdownSeconds(now + 14_200, now), 15);
  assert.equal(computeRemainingCountdownSeconds(now - 500, now), 0);
  assert.equal(computeRemainingCountdownSeconds(undefined, now), 0);

  const providerErr = getErrorPresentation({
    id: 'e1',
    role: 'assistant',
    content: '',
    error: 'Missing key',
    timestamp: '10:45 AM',
    errorCode: 'PROVIDER_NOT_CONFIGURED',
    envVarHint: 'OPENAI_API_KEY',
  });
  assert.equal(providerErr.category, 'provider');
  assert.ok(providerErr.guidance?.includes('OPENAI_API_KEY'));

  const rateLimitErr = getErrorPresentation({
    id: 'e2',
    role: 'assistant',
    content: '',
    error: 'Too many requests',
    timestamp: '10:46 AM',
    errorCode: 'AI_RATE_LIMIT_EXCEEDED',
    retryAfterSeconds: 20,
  });
  assert.equal(rateLimitErr.category, 'rate_limit');

  const quotaErr = getErrorPresentation({
    id: 'e3',
    role: 'assistant',
    content: '',
    error: 'Out of credits',
    timestamp: '10:47 AM',
    errorCode: 'INSUFFICIENT_CREDITS',
  });
  assert.equal(quotaErr.category, 'quota');
});

test('LeftAIPanel renders real metadata, omits missing metrics, preserves Stopped badge, and renders rate-limit countdown', () => {
  const now = Date.now();
  const messages: ChatMessage[] = [
    {
      id: 'u1',
      role: 'user',
      content: 'Explain the auth flow',
      timestamp: '10:40 AM',
      mode: 'ask',
    },
    {
      id: 'a1',
      role: 'assistant',
      content: '## Auth Overview\n\nUses **Supabase** JWT tokens.',
      timestamp: '10:41 AM',
      mode: 'ask',
      modelId: 'gemini-4-hydrogen',
      providerId: 'gemini',
      tokensInput: 512,
      tokensOutput: 128,
      creditsUsed: 1,
    },
    {
      id: 'a2',
      role: 'assistant',
      content: 'Partial answer before user clicked stop.',
      timestamp: '10:42 AM',
      mode: 'ask',
      aborted: true,
    },
    {
      id: 'a3',
      role: 'assistant',
      content: '',
      error: 'Rate limit exceeded. Please wait.',
      timestamp: '10:43 AM',
      retryable: true,
      errorCode: 'AI_RATE_LIMIT_EXCEEDED',
      retryAfterSeconds: 18,
      rateLimitResetAt: now + 18_000,
    },
    {
      id: 'a4',
      role: 'assistant',
      content: '',
      error: 'OpenAI API key is not configured.',
      timestamp: '10:44 AM',
      errorCode: 'PROVIDER_NOT_CONFIGURED',
      envVarHint: 'OPENAI_API_KEY',
    },
  ];

  const html = renderToStaticMarkup(
    React.createElement(LeftAIPanel, createPanelProps({ messages, selectedModel: 'gpt-4.1' }))
  );

  // Real metadata shown for a1
  assert.ok(html.includes('Gemini 4 Hydrogen'));
  assert.ok(html.includes('Google Gemini'));
  assert.ok(html.includes('In 512'));
  assert.ok(html.includes('Out 128'));
  assert.ok(html.includes('1 credit'));

  // Markdown rendered for assistant message
  assert.ok(html.includes('<h2'));
  assert.ok(html.includes('Auth Overview'));

  // Aborted indicator preserved
  assert.ok(html.includes('Stopped'));

  // Error states rendered cleanly with role="alert"
  assert.ok(html.includes('Rate Limit Reached'));
  assert.ok(html.includes('Retry in '));
  assert.ok(html.includes('Provider Not Configured'));
  assert.ok(html.includes('Switch to Gemini (Default)'));
});

test('LeftAIPanel renders polished empty state with mode-specific prompt suggestions', () => {
  const html = renderToStaticMarkup(
    React.createElement(LeftAIPanel, createPanelProps({ messages: [], aiMode: 'ask' }))
  );
  assert.ok(html.includes('Ask mode'));
  assert.ok(html.includes('Acme SaaS'));
  assert.ok(html.includes('Build, inspect, and iterate with ProjectForge AI'));
  assert.ok(html.includes('Explain active file'));
  assert.ok(html.includes('Architecture &amp; security review'));
});

// ============================================================================
// 5. ACCESSIBILITY & KEYBOARD NAVIGATION CONTRACTS
// ============================================================================

test('LeftAIPanel renders accessible landmarks, ARIA roles, screen-reader labels, and focus-visible indicators', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      LeftAIPanel,
      createPanelProps({
        messages: [
          {
            id: 'a-err',
            role: 'assistant',
            content: '',
            error: 'Temporary network error',
            timestamp: '10:50 AM',
            retryable: true,
          },
        ],
      })
    )
  );

  assert.ok(html.includes('aria-label="AI conversation panel"'));
  assert.ok(html.includes('role="radiogroup"'));
  assert.ok(html.includes('aria-label="AI execution mode"'));
  assert.ok(html.includes('role="radio"'));
  assert.ok(html.includes('aria-checked="true"'));
  assert.ok(html.includes('role="log"'));
  assert.ok(html.includes('aria-live="polite"'));
  assert.ok(html.includes('role="alert"'));
  assert.ok(html.includes('aria-label="Select AI model"'));
  assert.ok(html.includes('aria-label="Send message"'));
  assert.ok(html.includes('aria-label="Attach specification, code, or schema file"'));
  assert.ok(html.includes('focus-visible:ring-2'));
});
