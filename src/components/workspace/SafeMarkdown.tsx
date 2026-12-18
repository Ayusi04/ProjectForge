import { useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'code'; language: string; code: string; unclosed?: boolean }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'unordered_list'; items: string[] }
  | { type: 'ordered_list'; start: number; items: string[] }
  | { type: 'paragraph'; lines: string[] };

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'bold'; children: InlineNode[] }
  | { type: 'italic'; children: InlineNode[] }
  | { type: 'bold_italic'; children: InlineNode[] }
  | { type: 'link'; label: string; href: string };

const SAFE_LINK_PROTOCOLS = new Set(['https:', 'http:', 'mailto:']);

const LANGUAGE_DISPLAY_NAMES: Record<string, string> = {
  ts: 'TypeScript',
  typescript: 'TypeScript',
  tsx: 'TSX',
  js: 'JavaScript',
  javascript: 'JavaScript',
  jsx: 'JSX',
  json: 'JSON',
  sql: 'SQL',
  bash: 'Bash',
  sh: 'Shell',
  shell: 'Shell',
  zsh: 'Shell',
  css: 'CSS',
  scss: 'SCSS',
  html: 'HTML',
  xml: 'XML',
  md: 'Markdown',
  markdown: 'Markdown',
  yaml: 'YAML',
  yml: 'YAML',
  py: 'Python',
  python: 'Python',
  go: 'Go',
  rust: 'Rust',
  rs: 'Rust',
  diff: 'Diff',
  graphql: 'GraphQL',
  prisma: 'Prisma',
  text: 'Plain Text',
  txt: 'Plain Text',
};

/**
 * Strictly validates Markdown link URLs so javascript:, data:, vbscript:,
 * protocol-relative URLs, or control-character obfuscated schemes are never rendered as links.
 */
export function sanitizeMarkdownUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Reject control characters or embedded whitespace inside schemes
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  // Allow safe in-page hash anchors
  if (/^#[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }

  // Block protocol-relative URLs (//evil.example)
  if (trimmed.startsWith('//')) return null;

  try {
    const parsed = new URL(trimmed);
    if (!SAFE_LINK_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatCodeLanguageLabel(rawLanguage: string): string {
  const clean = rawLanguage.trim().toLowerCase().replace(/[^a-z0-9+#._-]/g, '');
  if (!clean) return 'Code';
  return LANGUAGE_DISPLAY_NAMES[clean] ?? clean.toUpperCase();
}

export async function copyCodeToClipboard(
  code: string,
  clipboardOverride?: { writeText: (text: string) => Promise<void> }
): Promise<boolean> {
  const clipboard =
    clipboardOverride ?? (typeof navigator !== 'undefined' ? navigator.clipboard : undefined);

  if (clipboard && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(code);
      return true;
    } catch {
      // Fall through to legacy textarea fallback if available in browser
    }
  }

  if (typeof document !== 'undefined' && document.body) {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = code;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }

  return false;
}

const HEADING_RE = /^(#{1,4})\s+(.+?)\s*#*$/;
const FENCE_OPEN_RE = /^(`{3,}|~{3,})\s*([a-zA-Z0-9+#._-]*)\s*$/;
const UNORDERED_ITEM_RE = /^\s*[-*+]\s+(.*)$/;
const ORDERED_ITEM_RE = /^\s*(\d+)\.\s+(.*)$/;
const BLOCKQUOTE_RE = /^\s*>\s?(.*)$/;

function isBlockStart(line: string): boolean {
  return (
    FENCE_OPEN_RE.test(line) ||
    HEADING_RE.test(line) ||
    BLOCKQUOTE_RE.test(line) ||
    UNORDERED_ITEM_RE.test(line) ||
    ORDERED_ITEM_RE.test(line)
  );
}

/**
 * Parses a Markdown string into structured block AST nodes without HTML injection.
 * Preserves whitespace and indentation inside fenced code blocks and handles
 * partially streamed (unclosed) fences gracefully.
 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  if (!markdown) return [];
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // 1. Fenced code block (``` or ~~~)
    const fenceMatch = line.match(FENCE_OPEN_RE);
    if (fenceMatch) {
      const fenceChars = fenceMatch[1]!;
      const fenceChar = fenceChars[0]!;
      const fenceLen = fenceChars.length;
      const language = fenceMatch[2] ?? '';
      const codeLines: string[] = [];
      let closed = false;
      i += 1;

      while (i < lines.length) {
        const current = lines[i]!;
        const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
        if (closeRe.test(current.trim())) {
          closed = true;
          i += 1;
          break;
        }
        codeLines.push(current);
        i += 1;
      }

      blocks.push({
        type: 'code',
        language,
        code: codeLines.join('\n'),
        unclosed: !closed,
      });
      continue;
    }

    // 2. Headings (H1 - H4)
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      const level = headingMatch[1]!.length as 1 | 2 | 3 | 4;
      blocks.push({
        type: 'heading',
        level,
        text: headingMatch[2]!.trim(),
      });
      i += 1;
      continue;
    }

    // 3. Blockquote
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qMatch = lines[i]!.match(BLOCKQUOTE_RE);
        if (!qMatch) break;
        quoteLines.push(qMatch[1] ?? '');
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // 4. Unordered list
    if (UNORDERED_ITEM_RE.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const uMatch = lines[i]!.match(UNORDERED_ITEM_RE);
        if (!uMatch) break;
        items.push(uMatch[1] ?? '');
        i += 1;
      }
      blocks.push({ type: 'unordered_list', items });
      continue;
    }

    // 5. Ordered list
    const firstOrdered = line.match(ORDERED_ITEM_RE);
    if (firstOrdered) {
      const start = Math.max(1, parseInt(firstOrdered[1]!, 10) || 1);
      const items: string[] = [];
      while (i < lines.length) {
        const oMatch = lines[i]!.match(ORDERED_ITEM_RE);
        if (!oMatch) break;
        items.push(oMatch[2] ?? '');
        i += 1;
      }
      blocks.push({ type: 'ordered_list', start, items });
      continue;
    }

    // 6. Paragraph
    const paragraphLines: string[] = [line];
    i += 1;
    while (i < lines.length) {
      const next = lines[i]!;
      if (!next.trim() || isBlockStart(next)) break;
      paragraphLines.push(next);
      i += 1;
    }
    blocks.push({ type: 'paragraph', lines: paragraphLines });
  }

  return blocks;
}

/**
 * Parses inline Markdown syntax (inline code, links, bold, italic, bold+italic)
 * into safe AST nodes rendered exclusively as React elements.
 */
export function parseInlineMarkdown(text: string, depth = 0): InlineNode[] {
  if (!text) return [];
  if (depth > 4) return [{ type: 'text', value: text }];

  const nodes: InlineNode[] = [];
  // Matches: `code`, [label](url), ***bold italic***, **bold**, __bold__, *italic*, _italic_
  const tokenRe =
    /(`[^`\n]+`)|(\[([^\]\n]+)\]\(([^)\s]+)\))|(\*\*\*([^*\n]+)\*\*\*)|(\*\*([^*\n]+)\*\*)|(__([^_\n]+)__)|(\*([^*\n]+)\*)|((?:^|[\s(])_([^_\n]+)_(?=$|[\s).,!?:;]))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    const matchStart = match.index;
    const fullMatch = match[0];

    // Special handling for boundary-prefixed _italic_ so leading whitespace/paren stays text
    if (match[13] !== undefined && fullMatch.length > match[13].length + 2) {
      const prefixChar = fullMatch[0]!;
      if (matchStart > lastIndex) {
        nodes.push({ type: 'text', value: text.slice(lastIndex, matchStart) });
      }
      nodes.push({ type: 'text', value: prefixChar });
      nodes.push({ type: 'italic', children: parseInlineMarkdown(match[13], depth + 1) });
      lastIndex = matchStart + fullMatch.length;
      continue;
    }

    if (matchStart > lastIndex) {
      nodes.push({ type: 'text', value: text.slice(lastIndex, matchStart) });
    }

    if (match[1]) {
      // Inline code
      nodes.push({ type: 'code', value: match[1].slice(1, -1) });
    } else if (match[2] && match[3] !== undefined && match[4] !== undefined) {
      // Link with strict URL validation
      const safeHref = sanitizeMarkdownUrl(match[4]);
      if (safeHref) {
        nodes.push({ type: 'link', label: match[3], href: safeHref });
      } else {
        // Render unsafe link text safely as plain text
        nodes.push({ type: 'text', value: match[3] });
      }
    } else if (match[6] !== undefined) {
      nodes.push({ type: 'bold_italic', children: parseInlineMarkdown(match[6], depth + 1) });
    } else if (match[8] !== undefined) {
      nodes.push({ type: 'bold', children: parseInlineMarkdown(match[8], depth + 1) });
    } else if (match[10] !== undefined) {
      nodes.push({ type: 'bold', children: parseInlineMarkdown(match[10], depth + 1) });
    } else if (match[12] !== undefined) {
      nodes.push({ type: 'italic', children: parseInlineMarkdown(match[12], depth + 1) });
    } else if (match[13] !== undefined) {
      nodes.push({ type: 'italic', children: parseInlineMarkdown(match[13], depth + 1) });
    } else {
      nodes.push({ type: 'text', value: fullMatch });
    }

    lastIndex = matchStart + fullMatch.length;
  }

  if (lastIndex < text.length) {
    nodes.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return nodes;
}

function renderInlineNodes(nodes: InlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return <span key={key}>{node.value}</span>;
      case 'code':
        return (
          <code
            key={key}
            className="font-mono text-[12px] px-1.5 py-0.5 rounded bg-[#1E173A] border border-white/[0.1] text-[#C7ECFF] break-words"
          >
            {node.value}
          </code>
        );
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-white">
            {renderInlineNodes(node.children, key)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic text-[#E4DDFB]">
            {renderInlineNodes(node.children, key)}
          </em>
        );
      case 'bold_italic':
        return (
          <strong key={key} className="font-semibold italic text-white">
            {renderInlineNodes(node.children, key)}
          </strong>
        );
      case 'link': {
        const isExternal = !node.href.startsWith('#');
        return (
          <a
            key={key}
            href={node.href}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer nofollow' : undefined}
            className="inline-flex items-center gap-0.5 text-[#5BC4FF] underline decoration-[#5BC4FF]/45 underline-offset-2 hover:text-[#93DBFF] hover:decoration-[#93DBFF] rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
          >
            <span>{node.label}</span>
            {isExternal && <ExternalLink className="w-3 h-3 shrink-0 opacity-80" aria-hidden="true" />}
          </a>
        );
      }
    }
  });
}

function MarkdownCodeBlock({
  language,
  code,
  unclosed,
}: {
  language: string;
  code: string;
  unclosed?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const languageLabel = formatCodeLanguageLabel(language);

  const handleCopy = async () => {
    const ok = await copyCodeToClipboard(code);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="my-2.5 rounded-xl overflow-hidden bg-[#060612] border border-white/[0.1]">
      <div className="px-3 py-1.5 bg-[#0F0C20] border-b border-white/[0.08] flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-medium text-[#C4B8EC] tracking-wide">
          {languageLabel}
          {unclosed ? ' · streaming' : ''}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={`Copy ${languageLabel} code block`}
          className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium text-[#D5CCF0] hover:text-white rounded-md hover:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#42B9FF]"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-[#42B9FF]" aria-hidden="true" />
              <span className="text-[#7DD3FC]">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto">
        <pre className="p-3 m-0 font-mono text-[12px] leading-[1.6] text-[#ECE8FF] whitespace-pre tab-size-2">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}

interface SafeMarkdownProps {
  content: string;
  className?: string;
}

export function SafeMarkdown({ content, className = '' }: SafeMarkdownProps) {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className={`space-y-2.5 text-[13.5px] leading-[1.62] text-[#ECE8FF] break-words ${className}`}>
      {blocks.map((block, index) => {
        const key = `md-block-${index}`;
        switch (block.type) {
          case 'heading': {
            const headingContent = renderInlineNodes(parseInlineMarkdown(block.text), key);
            if (block.level === 1) {
              return (
                <h1 key={key} className="font-display text-[17px] font-semibold text-white tracking-tight pt-1">
                  {headingContent}
                </h1>
              );
            }
            if (block.level === 2) {
              return (
                <h2 key={key} className="font-display text-[15.5px] font-semibold text-white tracking-tight pt-1">
                  {headingContent}
                </h2>
              );
            }
            if (block.level === 3) {
              return (
                <h3 key={key} className="font-display text-[14.5px] font-semibold text-[#F1EDFF] pt-0.5">
                  {headingContent}
                </h3>
              );
            }
            return (
              <h4 key={key} className="font-display text-[13.5px] font-semibold text-[#DDD6FE] pt-0.5">
                {headingContent}
              </h4>
            );
          }

          case 'code':
            return (
              <MarkdownCodeBlock
                key={key}
                language={block.language}
                code={block.code}
                unclosed={block.unclosed}
              />
            );

          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="px-3.5 py-2.5 rounded-xl bg-[#16112B]/85 border border-white/[0.09] text-[#D5CCF0] italic space-y-1"
              >
                {block.lines.map((line, lineIdx) => (
                  <p key={`${key}-q-${lineIdx}`} className="m-0">
                    {renderInlineNodes(parseInlineMarkdown(line), `${key}-q-${lineIdx}`)}
                  </p>
                ))}
              </blockquote>
            );

          case 'unordered_list':
            return (
              <ul key={key} className="list-disc pl-5 space-y-1 text-[#ECE8FF] marker:text-[#8E77E8]">
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-ul-${itemIdx}`} className="pl-0.5">
                    {renderInlineNodes(parseInlineMarkdown(item), `${key}-ul-${itemIdx}`)}
                  </li>
                ))}
              </ul>
            );

          case 'ordered_list':
            return (
              <ol
                key={key}
                start={block.start}
                className="list-decimal pl-5 space-y-1 text-[#ECE8FF] marker:text-[#68C3FF] marker:font-mono marker:text-[12px]"
              >
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-ol-${itemIdx}`} className="pl-0.5">
                    {renderInlineNodes(parseInlineMarkdown(item), `${key}-ol-${itemIdx}`)}
                  </li>
                ))}
              </ol>
            );

          case 'paragraph':
            return (
              <p key={key} className="m-0">
                {block.lines.map((line, lineIdx) => (
                  <span key={`${key}-p-${lineIdx}`}>
                    {lineIdx > 0 && <br />}
                    {renderInlineNodes(parseInlineMarkdown(line), `${key}-p-${lineIdx}`)}
                  </span>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
