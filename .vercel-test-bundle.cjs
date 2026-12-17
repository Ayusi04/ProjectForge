var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// api/index.ts
var index_exports = {};
__export(index_exports, {
  default: () => index_default
});
module.exports = __toCommonJS(index_exports);

// server.ts
var import_config = require("dotenv/config");
var import_node_crypto13 = __toESM(require("node:crypto"), 1);
var import_node_url = require("node:url");
var import_cookie_parser = __toESM(require("cookie-parser"), 1);
var import_express = __toESM(require("express"), 1);
var import_path3 = __toESM(require("path"), 1);

// server/config/runtime.ts
function parseHostnameOrigin(rawHostOrUrl) {
  const trimmed = rawHostOrUrl?.trim();
  if (!trimmed) return null;
  const candidate = trimmed.startsWith("http://") || trimmed.startsWith("https://") ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}
function isVercelRuntime() {
  return process.env["VERCEL"] === "1" || Boolean(process.env["VERCEL_ENV"]?.trim());
}
function isServerlessRuntime() {
  return isVercelRuntime() || Boolean(process.env["AWS_LAMBDA_FUNCTION_NAME"]?.trim());
}
function isProductionRuntime() {
  return process.env["NODE_ENV"] === "production" || process.env["VERCEL_ENV"] === "production";
}
function getTrustedOrigins() {
  const origins = /* @__PURE__ */ new Set();
  const configuredAppUrl = parseHostnameOrigin(process.env["APP_URL"]);
  if (configuredAppUrl) {
    origins.add(configuredAppUrl);
  }
  const rawTrusted = process.env["TRUSTED_ORIGINS"] || "";
  for (const item of rawTrusted.split(",")) {
    const normalized = parseHostnameOrigin(item);
    if (normalized) {
      origins.add(normalized);
    }
  }
  if (isVercelRuntime()) {
    for (const vercelHost of [
      process.env["VERCEL_PROJECT_PRODUCTION_URL"],
      process.env["VERCEL_BRANCH_URL"],
      process.env["VERCEL_URL"]
    ]) {
      const normalized = parseHostnameOrigin(vercelHost);
      if (normalized) {
        origins.add(normalized);
      }
    }
  }
  if (!isProductionRuntime() && !isServerlessRuntime()) {
    const port = Number(process.env["PORT"] || 3e3);
    origins.add("http://localhost:3000");
    origins.add("http://127.0.0.1:3000");
    if (Number.isFinite(port) && port > 0) {
      origins.add(`http://localhost:${port}`);
      origins.add(`http://127.0.0.1:${port}`);
    }
  }
  return origins;
}
function isTrustedOrigin(originHeader) {
  if (!originHeader) return false;
  const normalized = parseHostnameOrigin(originHeader);
  if (!normalized) return false;
  return getTrustedOrigins().has(normalized);
}
function resolveRequestOrigin(req) {
  if (!req) return null;
  const forwardedHost = req.headers["x-forwarded-host"];
  const hostHeader = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost || req.headers.host;
  if (!hostHeader || typeof hostHeader !== "string") return null;
  const forwardedProto = req.headers["x-forwarded-proto"];
  const proto = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)?.split(",")[0]?.trim() || req.protocol || "https";
  const candidate = parseHostnameOrigin(`${proto}://${hostHeader.split(",")[0].trim()}`);
  if (!candidate) return null;
  return getTrustedOrigins().has(candidate) ? candidate : null;
}
function getCanonicalAppUrl(req) {
  const fromRequest = resolveRequestOrigin(req);
  if (fromRequest) return fromRequest;
  const fromAppUrl = parseHostnameOrigin(process.env["APP_URL"]);
  if (fromAppUrl) return fromAppUrl;
  if (isVercelRuntime()) {
    const fromProd = parseHostnameOrigin(process.env["VERCEL_PROJECT_PRODUCTION_URL"]);
    if (fromProd) return fromProd;
    const fromDeploy = parseHostnameOrigin(process.env["VERCEL_URL"]);
    if (fromDeploy) return fromDeploy;
  }
  const port = Number(process.env["PORT"] || 3e3);
  return `http://localhost:${Number.isFinite(port) && port > 0 ? port : 3e3}`;
}

// server/aiProviders.ts
var import_genai = require("@google/genai");
var DEFAULT_AI_MODEL_ID = "gemini-4-hydrogen";
var MODEL_CATALOG = [
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    provider: "gemini",
    providerLabel: "Google Gemini",
    description: "Default AI provider \xB7 Fast full-stack React, TypeScript & UI synthesis",
    contextWindow: "1M tokens",
    envVarName: "GEMINI_API_KEY",
    optional: false,
    isDefault: true
  },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash Lite",
    provider: "gemini",
    providerLabel: "Google Gemini",
    description: "Ultra-low latency edits and small component tasks",
    contextWindow: "1M tokens",
    envVarName: "GEMINI_API_KEY",
    optional: false
  },
  {
    id: "gpt-4.1",
    name: "GPT-4.1",
    provider: "openai",
    providerLabel: "OpenAI",
    description: "Optional integration \xB7 Multi-file code generation & refactoring",
    contextWindow: "1M tokens",
    envVarName: "OPENAI_API_KEY",
    optional: true
  },
  {
    id: "gpt-4.1-mini",
    name: "GPT-4.1 Mini",
    provider: "openai",
    providerLabel: "OpenAI",
    description: "Optional integration \xB7 Rapid component edits & Tailwind styling",
    contextWindow: "1M tokens",
    envVarName: "OPENAI_API_KEY",
    optional: true
  },
  {
    id: "claude-sonnet-4-20250514",
    name: "Claude Sonnet 4",
    provider: "anthropic",
    providerLabel: "Anthropic",
    description: "Optional integration \xB7 Structured frontend architecture & TypeScript",
    contextWindow: "200k tokens",
    envVarName: "ANTHROPIC_API_KEY",
    optional: true
  },
  {
    id: "claude-3-7-sonnet-latest",
    name: "Claude 3.7 Sonnet",
    provider: "anthropic",
    providerLabel: "Anthropic",
    description: "Optional integration \xB7 Detailed reasoning & incremental diff editing",
    contextWindow: "200k tokens",
    envVarName: "ANTHROPIC_API_KEY",
    optional: true
  }
];
function isProviderConfigured(provider) {
  if (provider === "gemini") return Boolean(process.env.GEMINI_API_KEY?.trim());
  if (provider === "openai") return Boolean(process.env.OPENAI_API_KEY?.trim());
  if (provider === "anthropic") return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  return false;
}
function getProviderCatalogWithStatus() {
  return MODEL_CATALOG.map((model) => ({
    ...model,
    configured: isProviderConfigured(model.provider)
  }));
}
function buildSystemInstruction(params) {
  const fileManifest = params.files.map((f) => {
    const clipped = f.content.length > 6e3 ? `${f.content.slice(0, 6e3)}
// ... (truncated for context)` : f.content;
    return `--- FILE: ${f.path} (${f.language}) ---
${clipped}`;
  }).join("\n\n");
  return [
    "You are the ProjectForge AI engineering engine inside an interactive React + TypeScript cloud IDE.",
    `Active project: "${params.projectName}" (${params.framework}).`,
    `Requested operation mode: ${params.mode === "edit" ? "INCREMENTAL EDIT MODE" : "SCAFFOLD / FULL FEATURE GENERATION"}.`,
    "",
    "CRITICAL RULES FOR CODE GENERATION:",
    "1. Only reference browser-safe React (`react`, `react-dom`) and `lucide-react` icons in UI files, plus Tailwind CSS utility classes.",
    "2. Every React project must keep `src/App.tsx` exporting either `export default function App()` or `export function App()` so the preview bundler mounts it cleanly.",
    "3. In INCREMENTAL EDIT MODE, inspect the existing project files carefully, identify ONLY the relevant files that need changes, and do NOT regenerate untouched files.",
    "4. In SCAFFOLD mode, generate a complete, cohesive multi-file project (for example: `package.json`, `src/App.tsx`, `src/components/Navbar.tsx`, `src/components/Hero.tsx`, `src/components/Pricing.tsx`, `src/pages/Dashboard.tsx`, `src/styles/globals.css`) with working interactive state.",
    "5. First, write a concise 2\u20134 sentence technical explanation / change summary for the developer.",
    "6. Whenever your response creates, modifies, or deletes project files, end your response with ONE fenced block labeled ```projectforge-changes containing valid JSON matching this exact schema:",
    "```projectforge-changes",
    "{",
    '  "mode": "edit" | "create",',
    '  "summary": "Short 1-sentence summary of the applied change",',
    '  "operations": [',
    "    {",
    '      "action": "upsert",',
    '      "path": "src/components/Navbar.tsx",',
    '      "language": "tsx",',
    '      "content": "full updated file contents here"',
    "    }",
    "  ]",
    "}",
    "```",
    'Supported `action` values: "upsert" (create or update file) and "delete" (remove file by path).',
    'Do not omit lines with `// ... existing code` inside `"content"`\u2014always provide complete file contents for any file you upsert so the Monaco editor and preview bundler stay valid.',
    "If the user is only asking a conceptual question with no code changes needed, answer clearly in prose and omit the `projectforge-changes` block.",
    "",
    "CURRENT PROJECT FILES:",
    fileManifest || "(No files yet)"
  ].join("\n");
}
function buildConversationMessages(params) {
  const recent = params.history.slice(-8).map((m) => ({
    role: m.role,
    content: m.content.slice(0, 3e3)
  }));
  return [...recent, { role: "user", content: params.prompt }];
}
async function streamGemini(modelId, systemInstruction, messages, signal, onTextChunk) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw Object.assign(
      new Error("Gemini credentials (GEMINI_API_KEY) are not configured on the server."),
      { code: "MISSING_API_KEY", status: 503, provider: "gemini", envVar: "GEMINI_API_KEY" }
    );
  }
  const ai = new import_genai.GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
  const contents = messages.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }]
  }));
  const stream = await ai.models.generateContentStream({
    model: modelId,
    contents,
    config: {
      systemInstruction
    }
  });
  for await (const chunk of stream) {
    if (signal.aborted) break;
    if (chunk.text) {
      onTextChunk(chunk.text);
    }
  }
}
async function streamOpenAI(modelId, systemInstruction, messages, signal, onTextChunk) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw Object.assign(
      new Error(
        "OpenAI is an optional integration and is not configured yet. Set OPENAI_API_KEY later to enable it, or switch to Gemini (default provider)."
      ),
      { code: "PROVIDER_NOT_CONFIGURED", status: 503, provider: "openai", envVar: "OPENAI_API_KEY" }
    );
  }
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: modelId,
      stream: true,
      messages: [
        { role: "system", content: systemInstruction },
        ...messages
      ]
    })
  });
  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => response.statusText);
    throw Object.assign(new Error(`OpenAI API error (${response.status}): ${errText}`), {
      status: response.status,
      provider: "openai"
    });
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done || signal.aborted) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === "[DONE]") return;
      try {
        const parsed = JSON.parse(payload);
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) onTextChunk(delta);
      } catch {
      }
    }
  }
}
async function streamAnthropic(modelId, systemInstruction, messages, signal, onTextChunk) {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) {
    throw Object.assign(
      new Error(
        "Anthropic is an optional integration and is not configured yet. Set ANTHROPIC_API_KEY later to enable it, or switch to Gemini (default provider)."
      ),
      { code: "PROVIDER_NOT_CONFIGURED", status: 503, provider: "anthropic", envVar: "ANTHROPIC_API_KEY" }
    );
  }
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: modelId,
      max_tokens: 8192,
      stream: true,
      system: systemInstruction,
      messages
    })
  });
  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => response.statusText);
    throw Object.assign(new Error(`Anthropic API error (${response.status}): ${errText}`), {
      status: response.status,
      provider: "anthropic"
    });
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done || signal.aborted) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      try {
        const parsed = JSON.parse(payload);
        if (parsed.type === "content_block_delta" && parsed.delta?.text) {
          onTextChunk(parsed.delta.text);
        }
      } catch {
      }
    }
  }
}
async function streamAICodingResponse(params) {
  const modelDef = MODEL_CATALOG.find((m) => m.id === params.modelId);
  if (!modelDef) {
    throw Object.assign(new Error(`Unsupported model "${params.modelId}".`), {
      status: 400,
      code: "UNSUPPORTED_MODEL"
    });
  }
  const systemInstruction = buildSystemInstruction(params);
  const messages = buildConversationMessages(params);
  if (modelDef.provider === "gemini") {
    return streamGemini(modelDef.id, systemInstruction, messages, params.signal, params.onTextChunk);
  }
  if (modelDef.provider === "openai") {
    return streamOpenAI(modelDef.id, systemInstruction, messages, params.signal, params.onTextChunk);
  }
  return streamAnthropic(modelDef.id, systemInstruction, messages, params.signal, params.onTextChunk);
}

// server/cloudProviders.ts
var import_path = __toESM(require("path"), 1);
var import_e2b = require("e2b");
var WORKSPACE_ROOT = "/home/user/workspace";
var MAX_FILES = 80;
var MAX_TOTAL_BYTES = 2 * 1024 * 1024;
var SANDBOX_TIMEOUT_MS = 3e5;
var COMMAND_TIMEOUT_MS = 3e4;
var INSTALL_TIMEOUT_MS = 12e4;
var sessionsByProject = /* @__PURE__ */ new Map();
function getCloudProvidersStatus() {
  return [
    {
      id: "e2b",
      name: "E2B Cloud Sandbox",
      description: "Optional integration \xB7 Isolated microVM containers with Node.js & Vite",
      envVarName: "E2B_API_KEY",
      configured: Boolean(process.env.E2B_API_KEY?.trim()),
      optional: true
    },
    {
      id: "daytona",
      name: "Daytona Workspace",
      description: "Optional integration \xB7 Managed cloud development containers via Daytona API",
      envVarName: "DAYTONA_API_KEY",
      configured: Boolean(process.env.DAYTONA_API_KEY?.trim()),
      optional: true
    }
  ];
}
function assertSessionOwnership(session, ownerUserId) {
  if (session.ownerUserId !== ownerUserId) {
    throw Object.assign(
      new Error("Forbidden: you do not have permission to access this cloud workspace."),
      { status: 403, code: "WORKSPACE_FORBIDDEN" }
    );
  }
}
function getWorkspaceSnapshot(projectId, ownerUserId) {
  const session = sessionsByProject.get(projectId);
  if (!session) return null;
  if (ownerUserId) {
    assertSessionOwnership(session, ownerUserId);
  }
  return session.snapshot;
}
function createMissingCredentialsError(providerId) {
  const envVar = providerId === "e2b" ? "E2B_API_KEY" : "DAYTONA_API_KEY";
  const label = providerId === "e2b" ? "E2B Cloud Sandbox" : "Daytona Workspace";
  return Object.assign(
    new Error(
      `${label} is an optional integration and is not configured yet. Add ${envVar} later to launch cloud containers; the React Sandbox and AI Builder continue to work independently.`
    ),
    {
      code: "CLOUD_PROVIDER_NOT_CONFIGURED",
      status: 503,
      provider: providerId,
      envVar
    }
  );
}
function sanitizeWorkspaceFiles(files) {
  if (!Array.isArray(files) || files.length === 0) {
    throw Object.assign(new Error("Workspace has no files to sync."), { status: 400 });
  }
  if (files.length > MAX_FILES) {
    throw Object.assign(new Error(`Workspace exceeds maximum limit of ${MAX_FILES} files.`), {
      status: 400
    });
  }
  let totalBytes = 0;
  const sanitized = [];
  for (const file of files) {
    const raw = (file.path ?? "").trim().replace(/\\/g, "/").replace(/^\/+/, "");
    if (!raw || raw.includes("..") || raw.includes("\0")) continue;
    if (/^\.env(\..+)?$/i.test(import_path.default.posix.basename(raw)) && !raw.endsWith(".env.example")) {
      continue;
    }
    const resolved = import_path.default.posix.resolve(WORKSPACE_ROOT, raw);
    if (!resolved.startsWith(`${WORKSPACE_ROOT}/`)) continue;
    const content = typeof file.content === "string" ? file.content : "";
    totalBytes += content.length;
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw Object.assign(new Error("Workspace payload exceeds 2 MB limit."), { status: 400 });
    }
    sanitized.push({ path: raw, fullPath: resolved, content });
  }
  return sanitized;
}
function validatePermittedCommand(rawCommand) {
  const trimmed = rawCommand.trim();
  if (!trimmed) {
    return { ok: false, error: "Command cannot be empty." };
  }
  if (trimmed.length > 300) {
    return { ok: false, error: "Command exceeds maximum allowed length (300 chars)." };
  }
  if (/[;&|`$><\n\r\\]/.test(trimmed)) {
    return {
      ok: false,
      error: "Shell chaining, pipes, and redirection characters are blocked for container safety."
    };
  }
  const tokens = trimmed.split(/\s+/);
  const bin = tokens[0];
  const arg1 = tokens[1] ?? "";
  if (bin === "npm") {
    if (arg1 === "install" || arg1 === "i" || arg1 === "ci") {
      const pkgArgs = tokens.slice(2);
      const validPkgs = pkgArgs.every((pkg) => /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*(@[a-z0-9.^~*-]+)?$/i.test(pkg) || pkg === "--save-dev" || pkg === "-D");
      if (!validPkgs) {
        return { ok: false, error: "Invalid package name argument in npm install." };
      }
      return { ok: true, command: trimmed };
    }
    if (arg1 === "run" && ["dev", "build", "lint", "preview", "start"].includes(tokens[2] ?? "")) {
      return { ok: true, command: trimmed };
    }
    if (["test", "-v", "--version"].includes(arg1)) {
      return { ok: true, command: trimmed };
    }
    return {
      ok: false,
      error: `Permitted npm commands: npm install, npm run dev|build|lint|start, npm test, npm -v.`
    };
  }
  if (bin === "npx" && arg1 === "tsc" && tokens[2] === "--noEmit") {
    return { ok: true, command: trimmed };
  }
  if (bin === "node" && (arg1 === "-v" || arg1 === "--version")) {
    return { ok: true, command: trimmed };
  }
  if (bin === "pwd" && tokens.length === 1) {
    return { ok: true, command: trimmed };
  }
  if (bin === "ls" && (tokens.length === 1 || tokens.length === 2 && (arg1 === "-la" || arg1 === "-l"))) {
    return { ok: true, command: trimmed };
  }
  if (bin === "cat" && tokens.length === 2 && !arg1.includes("..") && !arg1.startsWith("/")) {
    return { ok: true, command: trimmed };
  }
  return {
    ok: false,
    error: `Command "${trimmed}" is not in the permitted workspace command allowlist. Permitted: npm install, npm run dev|build|lint, npx tsc --noEmit, ls, pwd, cat <file>, node -v, npm -v.`
  };
}
function getFrameworkDevCommand(framework) {
  const lower = framework.toLowerCase();
  if (lower.includes("next")) return "npm run dev -- -p 3000 -H 0.0.0.0";
  if (lower.includes("node") || lower.includes("api")) return "npm run dev";
  return "npm run dev -- --port 3000 --host 0.0.0.0";
}
async function startDaytonaWorkspace(params) {
  const apiKey = process.env.DAYTONA_API_KEY?.trim();
  if (!apiKey) throw createMissingCredentialsError("daytona");
  const baseUrl = (process.env.DAYTONA_API_URL?.trim() || "https://app.daytona.io/api").replace(
    /\/+$/,
    ""
  );
  const createRes = await fetch(`${baseUrl}/sandbox`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      name: `pf-${params.projectId.slice(0, 12)}-${Date.now()}`,
      autoStopInterval: 5,
      labels: { projectforgeProjectId: params.projectId }
    })
  });
  if (!createRes.ok) {
    const errBody = await createRes.text().catch(() => createRes.statusText);
    throw new Error(`Daytona API error (${createRes.status}): ${errBody}`);
  }
  const sandboxData = await createRes.json();
  if (!sandboxData.id) {
    throw new Error("Daytona did not return a sandbox ID.");
  }
  const snapshot = {
    workspaceId: `ws_${Date.now()}`,
    projectId: params.projectId,
    ownerUserId: params.ownerUserId,
    providerId: "daytona",
    sandboxId: sandboxData.id,
    status: "running",
    previewUrl: null,
    framework: params.framework,
    startedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  sessionsByProject.set(params.projectId, { ownerUserId: params.ownerUserId, snapshot });
  return snapshot;
}
async function startCloudWorkspace(params) {
  const existing = sessionsByProject.get(params.projectId);
  if (existing) {
    assertSessionOwnership(existing, params.ownerUserId);
    await stopCloudWorkspace(params.projectId, params.ownerUserId).catch(() => {
    });
  }
  const cleanFiles = sanitizeWorkspaceFiles(params.files);
  if (params.providerId === "daytona") {
    return startDaytonaWorkspace({
      projectId: params.projectId,
      ownerUserId: params.ownerUserId,
      projectName: params.projectName,
      framework: params.framework,
      files: cleanFiles
    });
  }
  const apiKey = process.env.E2B_API_KEY?.trim();
  if (!apiKey) {
    throw createMissingCredentialsError("e2b");
  }
  const sandbox = await import_e2b.Sandbox.create({
    apiKey,
    timeoutMs: SANDBOX_TIMEOUT_MS,
    metadata: {
      projectId: params.projectId,
      ownerUserId: params.ownerUserId,
      framework: params.framework
    }
  });
  await sandbox.commands.run(`mkdir -p ${WORKSPACE_ROOT}`, { timeoutMs: 1e4 });
  await sandbox.files.write(
    cleanFiles.map((f) => ({ path: f.fullPath, data: f.content }))
  );
  const previewHost = sandbox.getHost(3e3);
  const snapshot = {
    workspaceId: `ws_${Date.now()}`,
    projectId: params.projectId,
    ownerUserId: params.ownerUserId,
    providerId: "e2b",
    sandboxId: sandbox.sandboxId,
    status: "running",
    previewUrl: previewHost ? `https://${previewHost}` : null,
    framework: params.framework,
    startedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  sessionsByProject.set(params.projectId, {
    ownerUserId: params.ownerUserId,
    snapshot,
    e2bSandbox: sandbox
  });
  return snapshot;
}
async function stopCloudWorkspace(projectId, ownerUserId) {
  const session = sessionsByProject.get(projectId);
  if (!session) {
    return {
      workspaceId: "",
      projectId,
      ownerUserId,
      providerId: "e2b",
      sandboxId: "",
      status: "stopped",
      previewUrl: null,
      framework: "",
      startedAt: ""
    };
  }
  assertSessionOwnership(session, ownerUserId);
  if (session.e2bSandbox) {
    await session.e2bSandbox.kill().catch(() => {
    });
  } else if (session.snapshot.providerId === "daytona" && process.env.DAYTONA_API_KEY?.trim()) {
    const baseUrl = (process.env.DAYTONA_API_URL?.trim() || "https://app.daytona.io/api").replace(
      /\/+$/,
      ""
    );
    await fetch(`${baseUrl}/sandbox/${session.snapshot.sandboxId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${process.env.DAYTONA_API_KEY.trim()}` }
    }).catch(() => {
    });
  }
  sessionsByProject.delete(projectId);
  return {
    ...session.snapshot,
    status: "stopped",
    previewUrl: null
  };
}
async function syncCloudWorkspaceFiles(projectId, ownerUserId, files) {
  const session = sessionsByProject.get(projectId);
  if (!session) {
    throw Object.assign(new Error("No running cloud workspace found for this project."), {
      status: 404,
      code: "WORKSPACE_NOT_RUNNING"
    });
  }
  assertSessionOwnership(session, ownerUserId);
  const cleanFiles = sanitizeWorkspaceFiles(files);
  if (session.e2bSandbox) {
    await session.e2bSandbox.files.write(
      cleanFiles.map((f) => ({ path: f.fullPath, data: f.content }))
    );
    return { ok: true, syncedCount: cleanFiles.length };
  }
  throw Object.assign(
    new Error("Live file sync for Daytona requires active toolbox socket configuration."),
    { status: 501 }
  );
}
async function runCloudCommandStream(params) {
  const session = sessionsByProject.get(params.projectId);
  if (!session) {
    throw Object.assign(
      new Error("Cloud workspace is stopped. Start a cloud container before executing commands."),
      { status: 409, code: "WORKSPACE_NOT_RUNNING" }
    );
  }
  assertSessionOwnership(session, params.ownerUserId);
  const validation = validatePermittedCommand(params.command);
  if (!validation.ok) {
    throw Object.assign(new Error(validation.error), {
      status: 400,
      code: "COMMAND_NOT_PERMITTED"
    });
  }
  if (!session.e2bSandbox) {
    throw Object.assign(
      new Error("Selected provider does not have an active remote command channel."),
      { status: 503, code: "MISSING_CLOUD_CREDENTIALS" }
    );
  }
  const isInstall = validation.command.startsWith("npm install") || validation.command.startsWith("npm i") || validation.command.startsWith("npm ci");
  const timeoutMs = isInstall ? INSTALL_TIMEOUT_MS : COMMAND_TIMEOUT_MS;
  if (params.background) {
    const handle = await session.e2bSandbox.commands.run(validation.command, {
      cwd: WORKSPACE_ROOT,
      background: true,
      timeoutMs: SANDBOX_TIMEOUT_MS,
      onStdout: (data) => params.onLog("stdout", data),
      onStderr: (data) => params.onLog("stderr", data)
    });
    session.devServerPid = handle.pid;
    params.onLog("system", `Started dev server process (PID ${handle.pid}) on port 3000`);
    return { exitCode: 0 };
  }
  const result = await session.e2bSandbox.commands.run(validation.command, {
    cwd: WORKSPACE_ROOT,
    timeoutMs,
    onStdout: (data) => params.onLog("stdout", data),
    onStderr: (data) => params.onLog("stderr", data)
  });
  return { exitCode: result.exitCode };
}
async function startCloudDevServer(params) {
  const session = sessionsByProject.get(params.projectId);
  if (!session) {
    throw Object.assign(new Error("Start the cloud workspace before launching the dev server."), {
      status: 409,
      code: "WORKSPACE_NOT_RUNNING"
    });
  }
  assertSessionOwnership(session, params.ownerUserId);
  const devCommand = getFrameworkDevCommand(params.framework);
  await runCloudCommandStream({
    projectId: params.projectId,
    ownerUserId: params.ownerUserId,
    command: devCommand,
    background: true,
    onLog: params.onLog
  });
  if (session.e2bSandbox) {
    const host = session.e2bSandbox.getHost(3e3);
    session.snapshot.previewUrl = host ? `https://${host}` : session.snapshot.previewUrl;
  }
  return { previewUrl: session.snapshot.previewUrl };
}

// server/middleware/authMiddleware.ts
var import_node_crypto3 = __toESM(require("node:crypto"), 1);

// server/services/billingStore.ts
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var import_node_crypto = __toESM(require("node:crypto"), 1);

// server/services/supabaseService.ts
var import_supabase_js = require("@supabase/supabase-js");
var import_pg = require("pg");
var cachedSupabaseUrl = "";
var cachedServiceKey = "";
var cachedClient = null;
var cachedDbUrl = "";
var cachedPool = null;
function getSupabaseEnvFlags() {
  const url = process.env.SUPABASE_URL?.trim() || "";
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim() || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  const dbUrl = process.env.SUPABASE_DB_URL?.trim() || "";
  let projectRef = null;
  if (url) {
    try {
      const parsed = new URL(url);
      const hostParts = parsed.hostname.split(".");
      projectRef = hostParts[0] || parsed.hostname;
    } catch {
      projectRef = null;
    }
  }
  return {
    url,
    anonKey,
    serviceRoleKey,
    dbUrl,
    urlConfigured: Boolean(url),
    anonKeyConfigured: Boolean(anonKey),
    serviceRoleConfigured: Boolean(serviceRoleKey),
    dbUrlConfigured: Boolean(dbUrl),
    projectRef
  };
}
function createSupabaseNotConfiguredError(detail) {
  return Object.assign(
    new Error(
      detail || "Supabase is not configured yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (and SUPABASE_DB_URL for direct SQL/DDL) in server environment secrets to run live backend operations."
    ),
    {
      code: "SUPABASE_NOT_CONFIGURED",
      status: 503,
      provider: "supabase"
    }
  );
}
function getSupabaseAdminClient() {
  const { url, serviceRoleKey } = getSupabaseEnvFlags();
  if (!url || !serviceRoleKey) {
    throw createSupabaseNotConfiguredError();
  }
  if (!cachedClient || cachedSupabaseUrl !== url || cachedServiceKey !== serviceRoleKey) {
    cachedSupabaseUrl = url;
    cachedServiceKey = serviceRoleKey;
    cachedClient = (0, import_supabase_js.createClient)(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
  }
  return cachedClient;
}
function getSupabasePgPool() {
  const { dbUrl } = getSupabaseEnvFlags();
  if (!dbUrl) {
    throw createSupabaseNotConfiguredError(
      "Direct PostgreSQL SQL execution requires SUPABASE_DB_URL in server secrets. Draft schemas and SQL generation remain available without it."
    );
  }
  if (!cachedPool || cachedDbUrl !== dbUrl) {
    if (cachedPool) {
      void cachedPool.end().catch(() => {
      });
    }
    cachedDbUrl = dbUrl;
    cachedPool = new import_pg.Pool({
      connectionString: dbUrl,
      max: 5,
      idleTimeoutMillis: 15e3,
      connectionTimeoutMillis: 5e3,
      statement_timeout: 1e4,
      ssl: { rejectUnauthorized: false }
    });
  }
  return cachedPool;
}
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
async function getSupabaseConnectionStatus(probeRemote = false) {
  const flags = getSupabaseEnvFlags();
  const hasRestCreds = flags.urlConfigured && flags.serviceRoleConfigured;
  if (!hasRestCreds && !flags.dbUrlConfigured) {
    return {
      provider: "supabase",
      connected: false,
      sqlConnected: false,
      urlConfigured: flags.urlConfigured,
      anonKeyConfigured: flags.anonKeyConfigured,
      serviceRoleConfigured: flags.serviceRoleConfigured,
      dbUrlConfigured: flags.dbUrlConfigured,
      projectRef: flags.projectRef,
      databaseSizeBytes: null,
      databaseSizeLabel: "Not Configured",
      latencyMs: null
    };
  }
  if (!probeRemote) {
    return {
      provider: "supabase",
      connected: hasRestCreds,
      sqlConnected: flags.dbUrlConfigured,
      urlConfigured: flags.urlConfigured,
      anonKeyConfigured: flags.anonKeyConfigured,
      serviceRoleConfigured: flags.serviceRoleConfigured,
      dbUrlConfigured: flags.dbUrlConfigured,
      projectRef: flags.projectRef,
      databaseSizeBytes: null,
      databaseSizeLabel: flags.dbUrlConfigured ? "Connected (click Verify to measure)" : "REST/Auth connected",
      latencyMs: null
    };
  }
  const startedAt = Date.now();
  let connected = false;
  let sqlConnected = false;
  let databaseSizeBytes = null;
  let errorMessage;
  if (hasRestCreds) {
    try {
      const client = getSupabaseAdminClient();
      const { error } = await client.storage.listBuckets();
      if (error) {
        errorMessage = error.message;
      } else {
        connected = true;
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : "Failed to connect to Supabase API.";
    }
  }
  if (flags.dbUrlConfigured) {
    try {
      const pool = getSupabasePgPool();
      const result = await pool.query(
        "SELECT pg_database_size(current_database())::text AS size_bytes"
      );
      sqlConnected = true;
      connected = true;
      const parsedSize = Number(result.rows[0]?.size_bytes ?? "0");
      databaseSizeBytes = Number.isFinite(parsedSize) ? parsedSize : null;
    } catch (err) {
      const pgErr = err instanceof Error ? err.message : "Failed to connect to Postgres via SUPABASE_DB_URL.";
      errorMessage = errorMessage ? `${errorMessage}; ${pgErr}` : pgErr;
    }
  }
  return {
    provider: "supabase",
    connected,
    sqlConnected,
    urlConfigured: flags.urlConfigured,
    anonKeyConfigured: flags.anonKeyConfigured,
    serviceRoleConfigured: flags.serviceRoleConfigured,
    dbUrlConfigured: flags.dbUrlConfigured,
    projectRef: flags.projectRef,
    databaseSizeBytes,
    databaseSizeLabel: databaseSizeBytes !== null ? formatBytes(databaseSizeBytes) : connected ? "Connected" : "Not connected",
    latencyMs: Date.now() - startedAt,
    error: errorMessage
  };
}

// server/services/billingStore.ts
var UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isValidUuid(value) {
  return UUID_REGEX.test(value.trim());
}
function getCurrentPeriodKey() {
  const now = /* @__PURE__ */ new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}
function getDefaultPlans() {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return [
    {
      id: "free",
      tier: "FREE",
      name: "Free",
      tagline: "Explore AI scaffolding, browser live preview, and local workspace drafts.",
      monthlyPriceCents: 0,
      yearlyPriceCents: 0,
      currency: "USD",
      monthlyAiCredits: 100,
      maxProjects: 3,
      allowedAiProviders: ["gemini"],
      allowedAiModels: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
      cloudExecutionMinutes: 30,
      storageLimitMb: 250,
      maxDeploymentsPerMonth: 10,
      githubIntegration: false,
      customDomains: false,
      priorityProcessing: false,
      teamCollaboration: false,
      advancedPermissions: false,
      customInfrastructure: false,
      prioritySupport: false,
      isCustomPricing: false,
      isActive: true,
      updatedAt: now
    },
    {
      id: "starter",
      tier: "STARTER",
      name: "Starter",
      tagline: "For solo builders shipping real apps with GitHub sync and multi-provider AI.",
      monthlyPriceCents: 1900,
      yearlyPriceCents: 18e3,
      currency: "USD",
      monthlyAiCredits: 1500,
      maxProjects: 15,
      allowedAiProviders: ["gemini", "openai", "anthropic"],
      allowedAiModels: [
        "gemini-3.5-flash-lite",
        "gemini-4-hydrogen",
        "gpt-4.1-mini",
        "claude-3-7-sonnet-latest"
      ],
      cloudExecutionMinutes: 300,
      storageLimitMb: 2048,
      maxDeploymentsPerMonth: 100,
      githubIntegration: true,
      customDomains: false,
      priorityProcessing: false,
      teamCollaboration: false,
      advancedPermissions: false,
      customInfrastructure: false,
      prioritySupport: false,
      isCustomPricing: false,
      isActive: true,
      updatedAt: now
    },
    {
      id: "pro",
      tier: "PRO",
      name: "Pro",
      tagline: "Production engineering velocity with advanced models, custom domains, and priority queues.",
      monthlyPriceCents: 4900,
      yearlyPriceCents: 46800,
      currency: "USD",
      monthlyAiCredits: 6e3,
      maxProjects: 100,
      allowedAiProviders: ["gemini", "openai", "anthropic"],
      allowedAiModels: [
        "gemini-4-hydrogen",
        "gemini-3.5-flash-lite",
        "gpt-4.1",
        "gpt-4.1-mini",
        "claude-sonnet-4-20250514",
        "claude-3-7-sonnet-latest"
      ],
      cloudExecutionMinutes: 1500,
      storageLimitMb: 20480,
      maxDeploymentsPerMonth: 1e3,
      githubIntegration: true,
      customDomains: true,
      priorityProcessing: true,
      teamCollaboration: false,
      advancedPermissions: false,
      customInfrastructure: false,
      prioritySupport: false,
      isCustomPricing: false,
      isActive: true,
      updatedAt: now
    },
    {
      id: "enterprise",
      tier: "ENTERPRISE",
      name: "Enterprise",
      tagline: "Custom usage quotas, team collaboration, RBAC governance, and dedicated infrastructure.",
      monthlyPriceCents: 29900,
      yearlyPriceCents: 299e3,
      currency: "USD",
      monthlyAiCredits: 5e4,
      maxProjects: 1e3,
      allowedAiProviders: ["gemini", "openai", "anthropic"],
      allowedAiModels: [
        "gemini-4-hydrogen",
        "gemini-3.5-flash-lite",
        "gpt-4.1",
        "gpt-4.1-mini",
        "claude-sonnet-4-20250514",
        "claude-3-7-sonnet-latest"
      ],
      cloudExecutionMinutes: 1e4,
      storageLimitMb: 204800,
      maxDeploymentsPerMonth: 1e4,
      githubIntegration: true,
      customDomains: true,
      priorityProcessing: true,
      teamCollaboration: true,
      advancedPermissions: true,
      customInfrastructure: true,
      prioritySupport: true,
      isCustomPricing: true,
      isActive: true,
      updatedAt: now
    }
  ];
}
function getConfiguredAdminEmails() {
  const fromEnv = (process.env["ADMIN_EMAILS"] || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return new Set(fromEnv);
}
function createInitialState() {
  return {
    subscriptionPlans: getDefaultPlans(),
    adminRoles: [],
    userSubscriptions: [],
    payments: [],
    invoices: [],
    usageRecords: [],
    creditBalances: [],
    creditTransactions: [],
    billingEvents: []
  };
}
var DATA_DIR = import_node_path.default.resolve(process.cwd(), ".data");
var STATE_FILE = import_node_path.default.join(DATA_DIR, "billing-state.json");
var globalState = globalThis;
function loadStateFromDisk() {
  try {
    if (import_node_fs.default.existsSync(STATE_FILE)) {
      const raw = import_node_fs.default.readFileSync(STATE_FILE, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.subscriptionPlans) && parsed.subscriptionPlans.length >= 4) {
        return {
          subscriptionPlans: parsed.subscriptionPlans,
          adminRoles: Array.isArray(parsed.adminRoles) ? parsed.adminRoles : [],
          userSubscriptions: Array.isArray(parsed.userSubscriptions) ? parsed.userSubscriptions : [],
          payments: Array.isArray(parsed.payments) ? parsed.payments : [],
          invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
          usageRecords: Array.isArray(parsed.usageRecords) ? parsed.usageRecords : [],
          creditBalances: Array.isArray(parsed.creditBalances) ? parsed.creditBalances : [],
          creditTransactions: Array.isArray(parsed.creditTransactions) ? parsed.creditTransactions : [],
          billingEvents: Array.isArray(parsed.billingEvents) ? parsed.billingEvents : []
        };
      }
    }
  } catch (err) {
    console.warn("Could not load local billing state; initializing fresh server store:", err);
  }
  const initial = createInitialState();
  persistStateToDisk(initial);
  return initial;
}
function persistStateToDisk(state) {
  if (isServerlessRuntime()) {
    if (!globalState.__pfBillingServerlessWarned) {
      globalState.__pfBillingServerlessWarned = true;
      console.warn(
        "[ProjectForge] Serverless runtime without Supabase billing DB: local .data/billing-state.json writes are disabled."
      );
    }
    return;
  }
  try {
    if (!import_node_fs.default.existsSync(DATA_DIR)) {
      import_node_fs.default.mkdirSync(DATA_DIR, { recursive: true });
    }
    import_node_fs.default.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), "utf8");
  } catch (err) {
    console.warn("Unable to persist local billing state:", err);
  }
}
function getBillingState() {
  if (!globalState.__pfBillingState) {
    globalState.__pfBillingState = loadStateFromDisk();
  }
  return globalState.__pfBillingState;
}
function commitBillingState() {
  const state = getBillingState();
  persistStateToDisk(state);
}
function isBillingDbConfigured() {
  const flags = getSupabaseEnvFlags();
  return Boolean(flags.urlConfigured && flags.serviceRoleConfigured);
}
var PLAN_ORDER = {
  free: 0,
  starter: 1,
  pro: 2,
  enterprise: 3
};
function mapPlanFromDb(row) {
  return {
    id: row.id,
    tier: row.tier,
    name: row.name,
    tagline: row.tagline,
    monthlyPriceCents: Number(row.monthly_price_cents),
    yearlyPriceCents: Number(row.yearly_price_cents),
    currency: row.currency,
    monthlyAiCredits: Number(row.monthly_ai_credits),
    maxProjects: Number(row.max_projects),
    allowedAiProviders: Array.isArray(row.allowed_ai_providers) ? row.allowed_ai_providers : ["gemini"],
    allowedAiModels: Array.isArray(row.allowed_ai_models) ? row.allowed_ai_models : [],
    cloudExecutionMinutes: Number(row.cloud_execution_minutes),
    storageLimitMb: Number(row.storage_limit_mb),
    maxDeploymentsPerMonth: Number(row.max_deployments_per_month),
    githubIntegration: Boolean(row.github_integration),
    customDomains: Boolean(row.custom_domains),
    priorityProcessing: Boolean(row.priority_processing),
    teamCollaboration: Boolean(row.team_collaboration),
    advancedPermissions: Boolean(row.advanced_permissions),
    customInfrastructure: Boolean(row.custom_infrastructure),
    prioritySupport: Boolean(row.priority_support),
    isCustomPricing: Boolean(row.is_custom_pricing),
    isActive: Boolean(row.is_active),
    updatedAt: row.updated_at
  };
}
function mapPlanToDb(plan) {
  return {
    id: plan.id,
    tier: plan.tier,
    name: plan.name,
    tagline: plan.tagline,
    monthly_price_cents: plan.monthlyPriceCents,
    yearly_price_cents: plan.yearlyPriceCents,
    currency: plan.currency,
    monthly_ai_credits: plan.monthlyAiCredits,
    max_projects: plan.maxProjects,
    allowed_ai_providers: plan.allowedAiProviders,
    allowed_ai_models: plan.allowedAiModels,
    cloud_execution_minutes: plan.cloudExecutionMinutes,
    storage_limit_mb: plan.storageLimitMb,
    max_deployments_per_month: plan.maxDeploymentsPerMonth,
    github_integration: plan.githubIntegration,
    custom_domains: plan.customDomains,
    priority_processing: plan.priorityProcessing,
    team_collaboration: plan.teamCollaboration,
    advanced_permissions: plan.advancedPermissions,
    custom_infrastructure: plan.customInfrastructure,
    priority_support: plan.prioritySupport,
    is_custom_pricing: plan.isCustomPricing,
    is_active: plan.isActive,
    updated_at: plan.updatedAt
  };
}
function mapAdminRoleFromDb(row) {
  return {
    userId: row.user_id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    grantedBy: row.granted_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function mapSubscriptionFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email,
    planId: row.plan_id,
    billingCycle: row.billing_cycle,
    status: row.status,
    provider: row.provider,
    providerSubscriptionId: row.provider_subscription_id,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    canceledAt: row.canceled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function mapPaymentFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email ?? "",
    subscriptionId: row.subscription_id,
    planId: row.plan_id,
    billingCycle: row.billing_cycle,
    provider: row.provider,
    providerOrderOrSessionId: row.provider_order_or_session_id,
    providerPaymentId: row.provider_payment_id,
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    status: row.status,
    failureReason: row.failure_reason,
    refundedAmountCents: Number(row.refunded_amount_cents ?? 0),
    refundedAt: row.refunded_at,
    verifiedAt: row.verified_at,
    createdAt: row.created_at
  };
}
function mapInvoiceFromDb(row) {
  const fallbackName = row.plan_id ? row.plan_id.charAt(0).toUpperCase() + row.plan_id.slice(1) : "Plan";
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    userId: row.user_id,
    userEmail: row.user_email,
    paymentId: row.payment_id,
    planId: row.plan_id,
    planName: row.plan_name && row.plan_name.trim() ? row.plan_name : fallbackName,
    billingCycle: row.billing_cycle,
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    status: row.status,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    issuedAt: row.issued_at
  };
}
function mapUsageFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    periodKey: row.period_key,
    aiTokens: Number(row.ai_tokens ?? 0),
    aiGenerations: Number(row.ai_generations ?? 0),
    aiProviderUsage: row.ai_provider_usage && typeof row.ai_provider_usage === "object" ? row.ai_provider_usage : {},
    cloudExecutionMinutes: Number(row.cloud_execution_minutes ?? 0),
    workspaceHours: Number(row.workspace_hours ?? 0),
    storageMb: Number(row.storage_mb ?? 0),
    deploymentsCount: Number(row.deployments_count ?? 0),
    projectCount: Number(row.project_count ?? 0),
    updatedAt: row.updated_at
  };
}
function mapCreditBalanceFromDb(row) {
  return {
    userId: row.user_id,
    balance: Number(row.balance),
    monthlyAllowance: Number(row.monthly_allowance),
    periodKey: row.period_key,
    updatedAt: row.updated_at
  };
}
function mapCreditTxFromDb(row) {
  return {
    id: row.id,
    userId: row.user_id,
    delta: Number(row.delta),
    balanceAfter: Number(row.balance_after),
    kind: row.kind,
    referenceId: row.reference_id,
    description: row.description,
    createdAt: row.created_at
  };
}
function mapBillingEventFromDb(row) {
  return {
    id: row.id,
    provider: row.provider,
    eventId: row.event_id,
    eventType: row.event_type,
    userId: row.user_id,
    payload: row.payload && typeof row.payload === "object" ? row.payload : {},
    processedAt: row.processed_at
  };
}
function throwBillingDbError(operation, err) {
  throw Object.assign(
    new Error(`Billing database error during ${operation}: ${err.message || "Unknown error"}`),
    { status: 500, code: err.code || "BILLING_DB_ERROR" }
  );
}
function createSupabaseBillingRepository() {
  async function ensurePlansSeeded() {
    if (globalState.__pfBillingPlansSeeded) return;
    const client = getSupabaseAdminClient();
    const defaults = getDefaultPlans().map(mapPlanToDb);
    const { error } = await client.from("subscription_plans").upsert(defaults, { onConflict: "id", ignoreDuplicates: true });
    if (error) {
      throwBillingDbError("seed subscription_plans", error);
    }
    globalState.__pfBillingPlansSeeded = true;
  }
  return {
    isPersistentDb: true,
    async listPlans() {
      await ensurePlansSeeded();
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("subscription_plans").select("*");
      if (error) throwBillingDbError("listPlans", error);
      const rows = data ?? [];
      return rows.map(mapPlanFromDb).sort((a, b) => (PLAN_ORDER[a.id] ?? 99) - (PLAN_ORDER[b.id] ?? 99));
    },
    async getPlanById(planId) {
      await ensurePlansSeeded();
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("subscription_plans").select("*").eq("id", planId).maybeSingle();
      if (error) throwBillingDbError("getPlanById", error);
      return data ? mapPlanFromDb(data) : null;
    },
    async updatePlan(planId, updated) {
      await ensurePlansSeeded();
      const client = getSupabaseAdminClient();
      const row = mapPlanToDb(updated);
      const { data, error } = await client.from("subscription_plans").update(row).eq("id", planId).select("*").maybeSingle();
      if (error) throwBillingDbError("updatePlan", error);
      if (!data) {
        throw Object.assign(new Error(`Plan "${planId}" not found.`), { status: 404 });
      }
      return mapPlanFromDb(data);
    },
    async listAdminRoles() {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("admin_roles").select("*").order("created_at", { ascending: false });
      if (error) throwBillingDbError("listAdminRoles", error);
      return (data ?? []).map(mapAdminRoleFromDb);
    },
    async getAdminRole(userId) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("admin_roles").select("*").eq("user_id", userId).maybeSingle();
      if (error) throwBillingDbError("getAdminRole", error);
      return data ? mapAdminRoleFromDb(data) : null;
    },
    async upsertAdminRole(record) {
      const client = getSupabaseAdminClient();
      const payload = {
        user_id: record.userId,
        email: record.email,
        display_name: record.displayName,
        role: record.role,
        granted_by: record.grantedBy,
        created_at: record.createdAt,
        updated_at: record.updatedAt
      };
      const { data, error } = await client.from("admin_roles").upsert(payload, { onConflict: "user_id" }).select("*").single();
      if (error) {
        if (error.code === "23505") {
          const { data: updatedByEmail, error: emailErr } = await client.from("admin_roles").update({
            user_id: record.userId,
            display_name: record.displayName,
            role: record.role,
            granted_by: record.grantedBy,
            updated_at: record.updatedAt
          }).eq("email", record.email).select("*").maybeSingle();
          if (!emailErr && updatedByEmail) {
            return mapAdminRoleFromDb(updatedByEmail);
          }
        }
        throwBillingDbError("upsertAdminRole", error);
      }
      return mapAdminRoleFromDb(data);
    },
    async listSubscriptions(userId) {
      const client = getSupabaseAdminClient();
      let query = client.from("user_subscriptions").select("*").order("created_at", { ascending: false });
      if (userId) {
        query = query.eq("user_id", userId);
      }
      const { data, error } = await query;
      if (error) throwBillingDbError("listSubscriptions", error);
      return (data ?? []).map(mapSubscriptionFromDb);
    },
    async getActiveSubscription(userId) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("user_subscriptions").select("*").eq("user_id", userId).in("status", ["active", "trialing"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throwBillingDbError("getActiveSubscription", error);
      return data ? mapSubscriptionFromDb(data) : null;
    },
    async getSubscriptionById(id) {
      if (!isValidUuid(id)) return null;
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("user_subscriptions").select("*").eq("id", id).maybeSingle();
      if (error) throwBillingDbError("getSubscriptionById", error);
      return data ? mapSubscriptionFromDb(data) : null;
    },
    async insertSubscription(sub) {
      await ensurePlansSeeded();
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("user_subscriptions").insert({
        id: sub.id,
        user_id: sub.userId,
        user_email: sub.userEmail,
        plan_id: sub.planId,
        billing_cycle: sub.billingCycle,
        status: sub.status,
        provider: sub.provider,
        provider_subscription_id: sub.providerSubscriptionId,
        current_period_start: sub.currentPeriodStart,
        current_period_end: sub.currentPeriodEnd,
        cancel_at_period_end: sub.cancelAtPeriodEnd,
        canceled_at: sub.canceledAt,
        created_at: sub.createdAt,
        updated_at: sub.updatedAt
      }).select("*").single();
      if (error) throwBillingDbError("insertSubscription", error);
      return mapSubscriptionFromDb(data);
    },
    async cancelActiveSubscriptions(userId, canceledAt) {
      const client = getSupabaseAdminClient();
      const { error } = await client.from("user_subscriptions").update({
        status: "canceled",
        canceled_at: canceledAt,
        updated_at: canceledAt
      }).eq("user_id", userId).eq("status", "active");
      if (error) throwBillingDbError("cancelActiveSubscriptions", error);
    },
    async updateSubscription(id, patch) {
      const client = getSupabaseAdminClient();
      const dbPatch = {};
      if (patch.status !== void 0) dbPatch["status"] = patch.status;
      if (patch.cancelAtPeriodEnd !== void 0) dbPatch["cancel_at_period_end"] = patch.cancelAtPeriodEnd;
      if (patch.canceledAt !== void 0) dbPatch["canceled_at"] = patch.canceledAt;
      if (patch.currentPeriodStart !== void 0) dbPatch["current_period_start"] = patch.currentPeriodStart;
      if (patch.currentPeriodEnd !== void 0) dbPatch["current_period_end"] = patch.currentPeriodEnd;
      if (patch.updatedAt !== void 0) dbPatch["updated_at"] = patch.updatedAt;
      const { data, error } = await client.from("user_subscriptions").update(dbPatch).eq("id", id).select("*").single();
      if (error) throwBillingDbError("updateSubscription", error);
      return mapSubscriptionFromDb(data);
    },
    async listPayments(userId, limit = 100) {
      const client = getSupabaseAdminClient();
      let query = client.from("payments").select("*").order("created_at", { ascending: false }).limit(limit);
      if (userId) {
        query = query.eq("user_id", userId);
      }
      const { data, error } = await query;
      if (error) throwBillingDbError("listPayments", error);
      return (data ?? []).map(mapPaymentFromDb);
    },
    async getPaymentById(id) {
      if (!isValidUuid(id)) return null;
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("payments").select("*").eq("id", id).maybeSingle();
      if (error) throwBillingDbError("getPaymentById", error);
      return data ? mapPaymentFromDb(data) : null;
    },
    async findPaymentByOrderOrSession(provider, orderOrSessionId) {
      const client = getSupabaseAdminClient();
      const { data: bySession, error: e1 } = await client.from("payments").select("*").eq("provider", provider).eq("provider_order_or_session_id", orderOrSessionId).maybeSingle();
      if (e1) throwBillingDbError("findPaymentByOrderOrSession", e1);
      if (bySession) return mapPaymentFromDb(bySession);
      if (isValidUuid(orderOrSessionId)) {
        const { data: byId, error: e2 } = await client.from("payments").select("*").eq("provider", provider).eq("id", orderOrSessionId).maybeSingle();
        if (e2) throwBillingDbError("findPaymentByOrderOrSession.byId", e2);
        if (byId) return mapPaymentFromDb(byId);
      }
      return null;
    },
    async findPaymentByProviderPaymentId(provider, providerPaymentId) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("payments").select("*").eq("provider", provider).eq("provider_payment_id", providerPaymentId).maybeSingle();
      if (error) throwBillingDbError("findPaymentByProviderPaymentId", error);
      return data ? mapPaymentFromDb(data) : null;
    },
    async insertPayment(payment) {
      await ensurePlansSeeded();
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("payments").insert({
        id: payment.id,
        user_id: payment.userId,
        user_email: payment.userEmail,
        subscription_id: payment.subscriptionId,
        plan_id: payment.planId,
        billing_cycle: payment.billingCycle,
        provider: payment.provider,
        provider_order_or_session_id: payment.providerOrderOrSessionId,
        provider_payment_id: payment.providerPaymentId,
        amount_cents: payment.amountCents,
        currency: payment.currency,
        status: payment.status,
        failure_reason: payment.failureReason,
        refunded_amount_cents: payment.refundedAmountCents,
        refunded_at: payment.refundedAt,
        verified_at: payment.verifiedAt,
        created_at: payment.createdAt
      }).select("*").single();
      if (error) throwBillingDbError("insertPayment", error);
      return mapPaymentFromDb(data);
    },
    async updatePayment(id, patch) {
      const client = getSupabaseAdminClient();
      const dbPatch = {};
      if (patch.subscriptionId !== void 0) dbPatch["subscription_id"] = patch.subscriptionId;
      if (patch.providerPaymentId !== void 0) dbPatch["provider_payment_id"] = patch.providerPaymentId;
      if (patch.status !== void 0) dbPatch["status"] = patch.status;
      if (patch.failureReason !== void 0) dbPatch["failure_reason"] = patch.failureReason;
      if (patch.refundedAmountCents !== void 0) dbPatch["refunded_amount_cents"] = patch.refundedAmountCents;
      if (patch.refundedAt !== void 0) dbPatch["refunded_at"] = patch.refundedAt;
      if (patch.verifiedAt !== void 0) dbPatch["verified_at"] = patch.verifiedAt;
      const { data, error } = await client.from("payments").update(dbPatch).eq("id", id).select("*").single();
      if (error) throwBillingDbError("updatePayment", error);
      return mapPaymentFromDb(data);
    },
    async listInvoices(userId, limit = 100) {
      const client = getSupabaseAdminClient();
      let query = client.from("invoices").select("*").order("issued_at", { ascending: false }).limit(limit);
      if (userId) {
        query = query.eq("user_id", userId);
      }
      const { data, error } = await query;
      if (error) throwBillingDbError("listInvoices", error);
      return (data ?? []).map(mapInvoiceFromDb);
    },
    async getInvoiceById(id) {
      if (!isValidUuid(id)) return null;
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("invoices").select("*").eq("id", id).maybeSingle();
      if (error) throwBillingDbError("getInvoiceById", error);
      return data ? mapInvoiceFromDb(data) : null;
    },
    async getInvoiceByPaymentId(paymentId) {
      if (!isValidUuid(paymentId)) return null;
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("invoices").select("*").eq("payment_id", paymentId).maybeSingle();
      if (error) throwBillingDbError("getInvoiceByPaymentId", error);
      return data ? mapInvoiceFromDb(data) : null;
    },
    async countInvoices() {
      const client = getSupabaseAdminClient();
      const { count, error } = await client.from("invoices").select("*", { count: "exact", head: true });
      if (error) throwBillingDbError("countInvoices", error);
      return count ?? 0;
    },
    async insertInvoice(invoice) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("invoices").insert({
        id: invoice.id,
        invoice_number: invoice.invoiceNumber,
        user_id: invoice.userId,
        user_email: invoice.userEmail,
        payment_id: invoice.paymentId,
        plan_id: invoice.planId,
        plan_name: invoice.planName,
        billing_cycle: invoice.billingCycle,
        amount_cents: invoice.amountCents,
        currency: invoice.currency,
        status: invoice.status,
        period_start: invoice.periodStart,
        period_end: invoice.periodEnd,
        issued_at: invoice.issuedAt
      }).select("*").single();
      if (error) throwBillingDbError("insertInvoice", error);
      return mapInvoiceFromDb(data);
    },
    async markInvoicesRefundedByPaymentId(paymentId) {
      if (!isValidUuid(paymentId)) return;
      const client = getSupabaseAdminClient();
      const { error } = await client.from("invoices").update({ status: "refunded" }).eq("payment_id", paymentId);
      if (error) throwBillingDbError("markInvoicesRefundedByPaymentId", error);
    },
    async listUsageRecords(userId, periodKey) {
      const client = getSupabaseAdminClient();
      let query = client.from("usage_records").select("*").order("period_key", { ascending: false });
      if (userId) query = query.eq("user_id", userId);
      if (periodKey) query = query.eq("period_key", periodKey);
      const { data, error } = await query;
      if (error) throwBillingDbError("listUsageRecords", error);
      return (data ?? []).map(mapUsageFromDb);
    },
    async getUsageRecord(userId, periodKey) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("usage_records").select("*").eq("user_id", userId).eq("period_key", periodKey).maybeSingle();
      if (error) throwBillingDbError("getUsageRecord", error);
      return data ? mapUsageFromDb(data) : null;
    },
    async insertOrGetUsageRecord(record) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("usage_records").insert({
        id: record.id,
        user_id: record.userId,
        period_key: record.periodKey,
        ai_tokens: record.aiTokens,
        ai_generations: record.aiGenerations,
        ai_provider_usage: record.aiProviderUsage,
        cloud_execution_minutes: record.cloudExecutionMinutes,
        workspace_hours: record.workspaceHours,
        storage_mb: record.storageMb,
        deployments_count: record.deploymentsCount,
        project_count: record.projectCount,
        updated_at: record.updatedAt
      }).select("*").single();
      if (!error && data) {
        return mapUsageFromDb(data);
      }
      if (error?.code === "23505") {
        const existing = await this.getUsageRecord(record.userId, record.periodKey);
        if (existing) return existing;
      }
      throwBillingDbError("insertOrGetUsageRecord", error ?? { message: "Insert failed" });
    },
    async updateUsageRecord(id, patch) {
      const client = getSupabaseAdminClient();
      const dbPatch = {};
      if (patch.aiTokens !== void 0) dbPatch["ai_tokens"] = patch.aiTokens;
      if (patch.aiGenerations !== void 0) dbPatch["ai_generations"] = patch.aiGenerations;
      if (patch.aiProviderUsage !== void 0) dbPatch["ai_provider_usage"] = patch.aiProviderUsage;
      if (patch.cloudExecutionMinutes !== void 0) {
        dbPatch["cloud_execution_minutes"] = patch.cloudExecutionMinutes;
      }
      if (patch.workspaceHours !== void 0) dbPatch["workspace_hours"] = patch.workspaceHours;
      if (patch.storageMb !== void 0) dbPatch["storage_mb"] = patch.storageMb;
      if (patch.deploymentsCount !== void 0) dbPatch["deployments_count"] = patch.deploymentsCount;
      if (patch.projectCount !== void 0) dbPatch["project_count"] = patch.projectCount;
      if (patch.updatedAt !== void 0) dbPatch["updated_at"] = patch.updatedAt;
      const { data, error } = await client.from("usage_records").update(dbPatch).eq("id", id).select("*").single();
      if (error) throwBillingDbError("updateUsageRecord", error);
      return mapUsageFromDb(data);
    },
    async getCreditBalance(userId) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("credit_balances").select("*").eq("user_id", userId).maybeSingle();
      if (error) throwBillingDbError("getCreditBalance", error);
      return data ? mapCreditBalanceFromDb(data) : null;
    },
    async insertCreditBalanceIfMissing(record) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("credit_balances").insert({
        user_id: record.userId,
        balance: record.balance,
        monthly_allowance: record.monthlyAllowance,
        period_key: record.periodKey,
        updated_at: record.updatedAt
      }).select("*").single();
      if (!error && data) {
        return { created: true, record: mapCreditBalanceFromDb(data) };
      }
      if (error?.code === "23505") {
        const existing = await this.getCreditBalance(record.userId);
        if (existing) return { created: false, record: existing };
      }
      throwBillingDbError("insertCreditBalanceIfMissing", error ?? { message: "Insert failed" });
    },
    async upsertCreditBalance(record) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("credit_balances").upsert(
        {
          user_id: record.userId,
          balance: record.balance,
          monthly_allowance: record.monthlyAllowance,
          period_key: record.periodKey,
          updated_at: record.updatedAt
        },
        { onConflict: "user_id" }
      ).select("*").single();
      if (error) throwBillingDbError("upsertCreditBalance", error);
      return mapCreditBalanceFromDb(data);
    },
    async rolloverCreditBalanceIfPeriodMatches(userId, previousPeriodKey, nextRecord) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("credit_balances").update({
        balance: nextRecord.balance,
        monthly_allowance: nextRecord.monthlyAllowance,
        period_key: nextRecord.periodKey,
        updated_at: nextRecord.updatedAt
      }).eq("user_id", userId).eq("period_key", previousPeriodKey).select("*").maybeSingle();
      if (error) throwBillingDbError("rolloverCreditBalanceIfPeriodMatches", error);
      if (data) {
        return { updated: true, record: mapCreditBalanceFromDb(data) };
      }
      const current = await this.getCreditBalance(userId);
      return { updated: false, record: current ?? nextRecord };
    },
    async conditionalDeductCredits(userId, amount, updatedAt) {
      const client = getSupabaseAdminClient();
      const current = await this.getCreditBalance(userId);
      if (!current || current.balance < amount) {
        return { deducted: false, record: current };
      }
      const nextBalance = current.balance - amount;
      const { data, error } = await client.from("credit_balances").update({
        balance: nextBalance,
        updated_at: updatedAt
      }).eq("user_id", userId).eq("balance", current.balance).gte("balance", amount).select("*").maybeSingle();
      if (error) throwBillingDbError("conditionalDeductCredits", error);
      if (data) {
        return { deducted: true, record: mapCreditBalanceFromDb(data) };
      }
      const retryCurrent = await this.getCreditBalance(userId);
      if (!retryCurrent || retryCurrent.balance < amount) {
        return { deducted: false, record: retryCurrent };
      }
      const { data: retryData, error: retryErr } = await client.from("credit_balances").update({
        balance: retryCurrent.balance - amount,
        updated_at: updatedAt
      }).eq("user_id", userId).eq("balance", retryCurrent.balance).gte("balance", amount).select("*").maybeSingle();
      if (retryErr) throwBillingDbError("conditionalDeductCredits.retry", retryErr);
      return retryData ? { deducted: true, record: mapCreditBalanceFromDb(retryData) } : { deducted: false, record: retryCurrent };
    },
    async insertCreditTransaction(tx) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("credit_transactions").insert({
        id: tx.id,
        user_id: tx.userId,
        delta: tx.delta,
        balance_after: tx.balanceAfter,
        kind: tx.kind,
        reference_id: tx.referenceId,
        description: tx.description,
        created_at: tx.createdAt
      }).select("*").single();
      if (error) throwBillingDbError("insertCreditTransaction", error);
      return mapCreditTxFromDb(data);
    },
    async listCreditTransactions(userId, limit = 50) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("credit_transactions").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit);
      if (error) throwBillingDbError("listCreditTransactions", error);
      return (data ?? []).map(mapCreditTxFromDb);
    },
    async getBillingEventByEventId(eventId) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("billing_events").select("*").eq("event_id", eventId).maybeSingle();
      if (error) throwBillingDbError("getBillingEventByEventId", error);
      return data ? mapBillingEventFromDb(data) : null;
    },
    async insertBillingEventIdempotent(evt) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("billing_events").insert({
        id: evt.id,
        provider: evt.provider,
        event_id: evt.eventId,
        event_type: evt.eventType,
        user_id: evt.userId,
        payload: evt.payload,
        processed_at: evt.processedAt
      }).select("*").single();
      if (!error && data) {
        return { inserted: true, event: mapBillingEventFromDb(data) };
      }
      if (error?.code === "23505") {
        const existing = await this.getBillingEventByEventId(evt.eventId);
        if (existing) return { inserted: false, event: existing };
      }
      throwBillingDbError("insertBillingEventIdempotent", error ?? { message: "Insert failed" });
    }
  };
}
function createLocalMemoryBillingRepository() {
  return {
    isPersistentDb: false,
    async listPlans() {
      return getBillingState().subscriptionPlans;
    },
    async getPlanById(planId) {
      return getBillingState().subscriptionPlans.find((p) => p.id === planId) ?? null;
    },
    async updatePlan(planId, updated) {
      const state = getBillingState();
      const idx = state.subscriptionPlans.findIndex((p) => p.id === planId);
      if (idx === -1) {
        throw Object.assign(new Error(`Plan "${planId}" not found.`), { status: 404 });
      }
      state.subscriptionPlans[idx] = updated;
      commitBillingState();
      return updated;
    },
    async listAdminRoles() {
      return getBillingState().adminRoles;
    },
    async getAdminRole(userId) {
      return getBillingState().adminRoles.find((r) => r.userId === userId) ?? null;
    },
    async upsertAdminRole(record) {
      const state = getBillingState();
      const idx = state.adminRoles.findIndex((r) => r.userId === record.userId);
      if (idx === -1) {
        state.adminRoles.push(record);
      } else {
        state.adminRoles[idx] = record;
      }
      commitBillingState();
      return record;
    },
    async listSubscriptions(userId) {
      const list = getBillingState().userSubscriptions;
      const filtered = userId ? list.filter((s) => s.userId === userId) : list;
      return [...filtered].sort((a, b) => a.createdAt < b.createdAt ? 1 : -1);
    },
    async getActiveSubscription(userId) {
      return getBillingState().userSubscriptions.find(
        (s) => s.userId === userId && (s.status === "active" || s.status === "trialing")
      ) ?? null;
    },
    async getSubscriptionById(id) {
      return getBillingState().userSubscriptions.find((s) => s.id === id) ?? null;
    },
    async insertSubscription(sub) {
      const state = getBillingState();
      state.userSubscriptions.unshift(sub);
      commitBillingState();
      return sub;
    },
    async cancelActiveSubscriptions(userId, canceledAt) {
      const state = getBillingState();
      for (const sub of state.userSubscriptions) {
        if (sub.userId === userId && sub.status === "active") {
          sub.status = "canceled";
          sub.canceledAt = canceledAt;
          sub.updatedAt = canceledAt;
        }
      }
      commitBillingState();
    },
    async updateSubscription(id, patch) {
      const state = getBillingState();
      const sub = state.userSubscriptions.find((s) => s.id === id);
      if (!sub) {
        throw Object.assign(new Error("Subscription not found."), { status: 404 });
      }
      Object.assign(sub, patch);
      commitBillingState();
      return sub;
    },
    async listPayments(userId, limit = 100) {
      const list = getBillingState().payments;
      return (userId ? list.filter((p) => p.userId === userId) : list).slice(0, limit);
    },
    async getPaymentById(id) {
      return getBillingState().payments.find((p) => p.id === id) ?? null;
    },
    async findPaymentByOrderOrSession(provider, orderOrSessionId) {
      return getBillingState().payments.find(
        (p) => p.provider === provider && (p.providerOrderOrSessionId === orderOrSessionId || p.id === orderOrSessionId)
      ) ?? null;
    },
    async findPaymentByProviderPaymentId(provider, providerPaymentId) {
      return getBillingState().payments.find(
        (p) => p.provider === provider && p.providerPaymentId === providerPaymentId
      ) ?? null;
    },
    async insertPayment(payment) {
      const state = getBillingState();
      state.payments.unshift(payment);
      commitBillingState();
      return payment;
    },
    async updatePayment(id, patch) {
      const state = getBillingState();
      const payment = state.payments.find((p) => p.id === id);
      if (!payment) {
        throw Object.assign(new Error("Payment record not found."), { status: 404 });
      }
      Object.assign(payment, patch);
      commitBillingState();
      return payment;
    },
    async listInvoices(userId, limit = 100) {
      const list = getBillingState().invoices;
      return (userId ? list.filter((inv) => inv.userId === userId) : list).slice(0, limit);
    },
    async getInvoiceById(id) {
      return getBillingState().invoices.find((i) => i.id === id) ?? null;
    },
    async getInvoiceByPaymentId(paymentId) {
      return getBillingState().invoices.find((i) => i.paymentId === paymentId) ?? null;
    },
    async countInvoices() {
      return getBillingState().invoices.length;
    },
    async insertInvoice(invoice) {
      const state = getBillingState();
      state.invoices.unshift(invoice);
      commitBillingState();
      return invoice;
    },
    async markInvoicesRefundedByPaymentId(paymentId) {
      const state = getBillingState();
      for (const inv of state.invoices) {
        if (inv.paymentId === paymentId) {
          inv.status = "refunded";
        }
      }
      commitBillingState();
    },
    async listUsageRecords(userId, periodKey) {
      return getBillingState().usageRecords.filter((u) => (!userId || u.userId === userId) && (!periodKey || u.periodKey === periodKey)).sort((a, b) => a.periodKey < b.periodKey ? 1 : -1);
    },
    async getUsageRecord(userId, periodKey) {
      return getBillingState().usageRecords.find(
        (u) => u.userId === userId && u.periodKey === periodKey
      ) ?? null;
    },
    async insertOrGetUsageRecord(record) {
      const state = getBillingState();
      const existing = state.usageRecords.find(
        (u) => u.userId === record.userId && u.periodKey === record.periodKey
      );
      if (existing) return existing;
      state.usageRecords.push(record);
      commitBillingState();
      return record;
    },
    async updateUsageRecord(id, patch) {
      const state = getBillingState();
      const rec = state.usageRecords.find((u) => u.id === id);
      if (!rec) {
        throw Object.assign(new Error("Usage record not found."), { status: 404 });
      }
      Object.assign(rec, patch);
      commitBillingState();
      return rec;
    },
    async getCreditBalance(userId) {
      return getBillingState().creditBalances.find((c) => c.userId === userId) ?? null;
    },
    async insertCreditBalanceIfMissing(record) {
      const state = getBillingState();
      const existing = state.creditBalances.find((c) => c.userId === record.userId);
      if (existing) return { created: false, record: existing };
      state.creditBalances.push(record);
      commitBillingState();
      return { created: true, record };
    },
    async upsertCreditBalance(record) {
      const state = getBillingState();
      const idx = state.creditBalances.findIndex((c) => c.userId === record.userId);
      if (idx === -1) {
        state.creditBalances.push(record);
      } else {
        state.creditBalances[idx] = record;
      }
      commitBillingState();
      return record;
    },
    async rolloverCreditBalanceIfPeriodMatches(userId, previousPeriodKey, nextRecord) {
      const state = getBillingState();
      const existing = state.creditBalances.find((c) => c.userId === userId);
      if (!existing || existing.periodKey !== previousPeriodKey) {
        return { updated: false, record: existing ?? nextRecord };
      }
      Object.assign(existing, nextRecord);
      commitBillingState();
      return { updated: true, record: existing };
    },
    async conditionalDeductCredits(userId, amount, updatedAt) {
      const state = getBillingState();
      const existing = state.creditBalances.find((c) => c.userId === userId) ?? null;
      if (!existing || existing.balance < amount) {
        return { deducted: false, record: existing };
      }
      existing.balance -= amount;
      existing.updatedAt = updatedAt;
      commitBillingState();
      return { deducted: true, record: existing };
    },
    async insertCreditTransaction(tx) {
      const state = getBillingState();
      state.creditTransactions.unshift(tx);
      commitBillingState();
      return tx;
    },
    async listCreditTransactions(userId, limit = 50) {
      return getBillingState().creditTransactions.filter((tx) => tx.userId === userId).slice(0, limit);
    },
    async getBillingEventByEventId(eventId) {
      return getBillingState().billingEvents.find((e) => e.eventId === eventId) ?? null;
    },
    async insertBillingEventIdempotent(evt) {
      const state = getBillingState();
      const existing = state.billingEvents.find((e) => e.eventId === evt.eventId);
      if (existing) return { inserted: false, event: existing };
      state.billingEvents.unshift(evt);
      commitBillingState();
      return { inserted: true, event: evt };
    }
  };
}
var supabaseBillingRepo = createSupabaseBillingRepository();
var localBillingRepo = createLocalMemoryBillingRepository();
function getBillingRepository() {
  if (globalState.__pfBillingTestRepo) {
    return globalState.__pfBillingTestRepo;
  }
  return isBillingDbConfigured() ? supabaseBillingRepo : localBillingRepo;
}
async function ensureUserBillingAccount(params) {
  const repo = getBillingRepository();
  const userId = params.userId.trim();
  const email = params.email.trim().toLowerCase();
  const configuredAdmins = getConfiguredAdminEmails();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const periodKey = getCurrentPeriodKey();
  const defaultRole = params.resolvedRole ?? (params.emailConfirmed && configuredAdmins.has(email) ? "admin" : "user");
  const existingRole = await repo.getAdminRole(userId);
  let userRole;
  if (!existingRole) {
    userRole = await repo.upsertAdminRole({
      userId,
      email,
      displayName: params.displayName?.trim() || email.split("@")[0] || "Developer",
      role: defaultRole,
      grantedBy: defaultRole !== "user" ? "system" : null,
      createdAt: now,
      updatedAt: now
    });
  } else {
    const nextDisplayName = params.displayName?.trim() || existingRole.displayName;
    const nextRole = params.resolvedRole ?? existingRole.role;
    const changed = nextDisplayName !== existingRole.displayName || email !== existingRole.email || nextRole !== existingRole.role;
    if (changed) {
      userRole = await repo.upsertAdminRole({
        ...existingRole,
        email,
        displayName: nextDisplayName,
        role: nextRole,
        updatedAt: now
      });
    } else {
      userRole = existingRole;
    }
  }
  const activeSub = await repo.getActiveSubscription(userRole.userId);
  if (!activeSub) {
    const plans = await repo.listPlans();
    const freePlan = plans.find((p) => p.id === "free") ?? getDefaultPlans()[0];
    await repo.insertSubscription({
      id: import_node_crypto.default.randomUUID(),
      userId: userRole.userId,
      userEmail: userRole.email,
      planId: "free",
      billingCycle: "monthly",
      status: "active",
      provider: "internal",
      providerSubscriptionId: null,
      currentPeriodStart: now,
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString(),
      cancelAtPeriodEnd: false,
      canceledAt: null,
      createdAt: now,
      updatedAt: now
    });
    await repo.insertCreditBalanceIfMissing({
      userId: userRole.userId,
      balance: freePlan.monthlyAiCredits,
      monthlyAllowance: freePlan.monthlyAiCredits,
      periodKey,
      updatedAt: now
    });
  }
  const existingUsage = await repo.getUsageRecord(userRole.userId, periodKey);
  if (!existingUsage) {
    await repo.insertOrGetUsageRecord({
      id: import_node_crypto.default.randomUUID(),
      userId: userRole.userId,
      periodKey,
      aiTokens: 0,
      aiGenerations: 0,
      aiProviderUsage: {},
      cloudExecutionMinutes: 0,
      workspaceHours: 0,
      storageMb: 0,
      deploymentsCount: 0,
      projectCount: 0,
      updatedAt: now
    });
  }
  return userRole;
}
async function syncBillingToPostgresIfConfigured() {
  const { dbUrlConfigured } = getSupabaseEnvFlags();
  if (!dbUrlConfigured || globalState.__pfPgSchemaReady) return;
  try {
    const schemaPath = import_node_path.default.resolve(process.cwd(), "supabase/migrations/20261214_billing_schema.sql");
    if (import_node_fs.default.existsSync(schemaPath)) {
      const ddl = import_node_fs.default.readFileSync(schemaPath, "utf8");
      const pool = getSupabasePgPool();
      await pool.query(ddl);
      globalState.__pfPgSchemaReady = true;
    }
  } catch (err) {
    console.warn("Optional Supabase billing schema sync skipped:", err instanceof Error ? err.message : err);
  }
}

// server/services/securityMiddleware.ts
var import_node_crypto2 = __toESM(require("node:crypto"), 1);
var import_node_fs2 = __toESM(require("node:fs"), 1);
var import_node_path2 = __toESM(require("node:path"), 1);
var SECURITY_EVENTS_FILE = import_node_path2.default.resolve(process.cwd(), ".data", "security-events.json");
var globalSecurity = globalThis;
function getSecurityEvents() {
  if (!globalSecurity.__pfSecurityEvents) {
    try {
      if (import_node_fs2.default.existsSync(SECURITY_EVENTS_FILE)) {
        const raw = import_node_fs2.default.readFileSync(SECURITY_EVENTS_FILE, "utf8");
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          globalSecurity.__pfSecurityEvents = parsed;
          return parsed;
        }
      }
    } catch {
    }
    globalSecurity.__pfSecurityEvents = [];
  }
  return globalSecurity.__pfSecurityEvents;
}
function logSecurityEvent(params) {
  const events = getSecurityEvents();
  const record = {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    eventType: params.eventType,
    userEmail: params.userEmail ?? null,
    ip: params.ip ?? "127.0.0.1",
    severity: params.severity,
    details: params.details
  };
  events.unshift(record);
  if (events.length > 500) events.length = 500;
  if (isServerlessRuntime()) {
    console.warn("[ProjectForge SecurityEvent]", JSON.stringify(record));
    return;
  }
  try {
    const dir = import_node_path2.default.dirname(SECURITY_EVENTS_FILE);
    if (!import_node_fs2.default.existsSync(dir)) import_node_fs2.default.mkdirSync(dir, { recursive: true });
    import_node_fs2.default.writeFileSync(SECURITY_EVENTS_FILE, JSON.stringify(events, null, 2), "utf8");
  } catch {
  }
}
function createRateLimiter(options) {
  const windowMs = options?.windowMs ?? 60 * 1e3;
  const maxRequests = options?.maxRequests ?? 150;
  if (!globalSecurity.__pfIpRateLimits) {
    globalSecurity.__pfIpRateLimits = /* @__PURE__ */ new Map();
  }
  const limits = globalSecurity.__pfIpRateLimits;
  return (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || "127.0.0.1";
    const now = Date.now();
    let record = limits.get(ip);
    if (!record || now > record.resetAt) {
      record = { count: 1, resetAt: now + windowMs };
      limits.set(ip, record);
      next();
      return;
    }
    record.count++;
    if (record.count > maxRequests) {
      logSecurityEvent({
        eventType: "rate_limit_exceeded",
        ip,
        severity: "medium",
        details: `Exceeded ${maxRequests} requests per ${windowMs / 1e3}s on ${req.path}`
      });
      res.status(429).json({
        error: "Too many requests. Please slow down.",
        code: "RATE_LIMIT_EXCEEDED"
      });
      return;
    }
    next();
  };
}
var DESTRUCTIVE_CHALLENGE_TTL_MS = 2 * 60 * 1e3;
var MAX_CHALLENGES = 500;
var globalChallengeStore = globalThis;
function getChallengeHmacKey() {
  const fromEnv = process.env["ENCRYPTION_SECRET"]?.trim() || process.env["AUTH_SESSION_SECRET"]?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  const serviceRole = process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (serviceRole && serviceRole.length >= 16) {
    return import_node_crypto2.default.createHmac("sha256", serviceRole).update("pf:destructive_challenge_hmac:v1").digest("hex");
  }
  if (!globalChallengeStore.__pfDestructiveChallengeKey) {
    globalChallengeStore.__pfDestructiveChallengeKey = import_node_crypto2.default.randomBytes(32).toString("hex");
  }
  return globalChallengeStore.__pfDestructiveChallengeKey;
}
function hashChallengeTarget(target) {
  return import_node_crypto2.default.createHash("sha256").update(target, "utf8").digest("hex");
}
function isSupabaseChallengeDbConfigured() {
  const flags = getSupabaseEnvFlags();
  return Boolean(flags.urlConfigured && flags.serviceRoleConfigured);
}
var supabaseChallengeRepo = {
  async insertChallenge({ nonce, userId, action, targetHash, expiresAtIso }) {
    const client = getSupabaseAdminClient();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    await client.from("destructive_challenges").delete().lt("expires_at", nowIso);
    const { error } = await client.from("destructive_challenges").insert({
      nonce,
      user_id: userId,
      action,
      target_hash: targetHash,
      expires_at: expiresAtIso
    });
    if (error) {
      throw Object.assign(
        new Error(`Failed to persist destructive confirmation challenge: ${error.message}`),
        { status: 500, code: "CHALLENGE_DB_ERROR" }
      );
    }
  },
  async findChallenge(nonce) {
    const client = getSupabaseAdminClient();
    const { data, error } = await client.from("destructive_challenges").select("nonce, user_id, action, target_hash, expires_at, consumed_at").eq("nonce", nonce).maybeSingle();
    if (error || !data) return null;
    return {
      nonce: String(data.nonce),
      userId: String(data.user_id),
      action: String(data.action),
      targetHash: String(data.target_hash),
      expiresAtIso: String(data.expires_at),
      consumedAtIso: data.consumed_at ? String(data.consumed_at) : null
    };
  },
  async consumeChallengeAtomic(nonce, userId, nowIso) {
    const client = getSupabaseAdminClient();
    const { data, error } = await client.from("destructive_challenges").update({ consumed_at: nowIso }).eq("nonce", nonce).eq("user_id", userId).is("consumed_at", null).select("nonce, user_id, action, target_hash, expires_at, consumed_at").maybeSingle();
    if (error || !data) return null;
    return {
      nonce: String(data.nonce),
      userId: String(data.user_id),
      action: String(data.action),
      targetHash: String(data.target_hash),
      expiresAtIso: String(data.expires_at),
      consumedAtIso: data.consumed_at ? String(data.consumed_at) : nowIso
    };
  }
};
function getActiveChallengeRepo() {
  if (globalChallengeStore.__pfDestructiveChallengeTestRepo) {
    return globalChallengeStore.__pfDestructiveChallengeTestRepo;
  }
  return isSupabaseChallengeDbConfigured() ? supabaseChallengeRepo : null;
}
async function issueDestructiveChallenge(params) {
  const now = Date.now();
  const nonce = import_node_crypto2.default.randomBytes(24).toString("hex");
  const targetHash = hashChallengeTarget(params.target);
  const expiresAt = now + DESTRUCTIVE_CHALLENGE_TTL_MS;
  const expiresAtIso = new Date(expiresAt).toISOString();
  const repo = getActiveChallengeRepo();
  if (repo) {
    await repo.insertChallenge({
      nonce,
      userId: params.userId,
      action: params.action,
      targetHash,
      expiresAtIso
    });
  } else {
    const store = globalChallengeStore.__pfDestructiveChallenges ??= /* @__PURE__ */ new Map();
    for (const [key, entry] of store.entries()) {
      if (entry.expiresAt <= now) store.delete(key);
    }
    while (store.size >= MAX_CHALLENGES) {
      const oldest = store.keys().next().value;
      if (!oldest) break;
      store.delete(oldest);
    }
    store.set(nonce, {
      userId: params.userId,
      action: params.action,
      targetHash,
      expiresAt
    });
  }
  const payload = `${nonce}.${params.userId}.${params.action}.${targetHash}`;
  const sig = import_node_crypto2.default.createHmac("sha256", getChallengeHmacKey()).update(payload).digest("base64url");
  return {
    challengeToken: `${nonce}.${sig}`,
    expiresAt: expiresAtIso
  };
}
async function consumeDestructiveChallenge(params) {
  if (!params.challengeToken || typeof params.challengeToken !== "string") {
    return {
      ok: false,
      reason: "Server-issued destructive action confirmation token is required."
    };
  }
  const [nonce, sig] = params.challengeToken.trim().split(".");
  if (!nonce || !sig) {
    return { ok: false, reason: "Malformed destructive confirmation token." };
  }
  const repo = getActiveChallengeRepo();
  let matchedUserId;
  let matchedAction;
  let matchedTargetHash;
  let matchedExpiresAtMs;
  if (repo) {
    const existing = await repo.findChallenge(nonce);
    if (!existing || existing.consumedAtIso !== null) {
      return {
        ok: false,
        reason: "Destructive confirmation challenge not found or already used."
      };
    }
    if (existing.userId !== params.userId) {
      return {
        ok: false,
        reason: "Destructive confirmation token belongs to a different user."
      };
    }
    const consumed = await repo.consumeChallengeAtomic(
      nonce,
      params.userId,
      (/* @__PURE__ */ new Date()).toISOString()
    );
    if (!consumed) {
      return {
        ok: false,
        reason: "Destructive confirmation challenge not found or already used."
      };
    }
    matchedUserId = consumed.userId;
    matchedAction = consumed.action;
    matchedTargetHash = consumed.targetHash;
    matchedExpiresAtMs = Date.parse(consumed.expiresAtIso);
  } else {
    const store = globalChallengeStore.__pfDestructiveChallenges;
    const entry = store?.get(nonce);
    if (!entry) {
      return { ok: false, reason: "Destructive confirmation challenge not found or already used." };
    }
    if (entry.userId !== params.userId) {
      return { ok: false, reason: "Destructive confirmation token belongs to a different user." };
    }
    store?.delete(nonce);
    matchedUserId = entry.userId;
    matchedAction = entry.action;
    matchedTargetHash = entry.targetHash;
    matchedExpiresAtMs = entry.expiresAt;
  }
  if (!Number.isFinite(matchedExpiresAtMs) || matchedExpiresAtMs <= Date.now()) {
    return { ok: false, reason: "Destructive confirmation token has expired." };
  }
  const expectedTargetHash = hashChallengeTarget(params.target);
  if (matchedAction !== params.action || matchedTargetHash !== expectedTargetHash) {
    return {
      ok: false,
      reason: "Destructive confirmation token does not match requested operation."
    };
  }
  const payload = `${nonce}.${matchedUserId}.${params.action}.${expectedTargetHash}`;
  const expectedSig = import_node_crypto2.default.createHmac("sha256", getChallengeHmacKey()).update(payload).digest("base64url");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length || !import_node_crypto2.default.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, reason: "Invalid destructive confirmation signature." };
  }
  return { ok: true };
}

// server/middleware/authMiddleware.ts
var globalAuthSecurity = globalThis;
var revokedTokens = globalAuthSecurity.__pfRevokedTokens ??= /* @__PURE__ */ new Map();
function hashToken(token) {
  return import_node_crypto3.default.createHash("sha256").update(token, "utf8").digest("hex");
}
function pruneRevokedTokens() {
  const now = Date.now();
  for (const [digest, expiresAt] of revokedTokens.entries()) {
    if (expiresAt <= now) {
      revokedTokens.delete(digest);
    }
  }
}
function isSupabaseRestConfigured() {
  const flags = getSupabaseEnvFlags();
  return Boolean(flags.urlConfigured && flags.serviceRoleConfigured);
}
var supabaseRevokedTokenRepo = {
  async upsertRevokedToken({ tokenHash, userId, expiresAtIso, revokedAtIso }) {
    const client = getSupabaseAdminClient();
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    await client.from("revoked_access_tokens").delete().lt("expires_at", nowIso);
    const { error } = await client.from("revoked_access_tokens").upsert(
      {
        token_hash: tokenHash,
        user_id: userId && isValidUuid(userId) ? userId : null,
        expires_at: expiresAtIso,
        revoked_at: revokedAtIso
      },
      { onConflict: "token_hash" }
    );
    if (error) {
      console.warn("[ProjectForge Auth] Failed to persist token revocation to DB:", error.message);
    }
  },
  async findValidRevokedToken(tokenHash, nowIso) {
    const client = getSupabaseAdminClient();
    const { data, error } = await client.from("revoked_access_tokens").select("expires_at").eq("token_hash", tokenHash).gt("expires_at", nowIso).maybeSingle();
    if (error || !data) return null;
    return { expiresAtIso: String(data.expires_at) };
  }
};
function getActiveRevokedRepo() {
  if (globalAuthSecurity.__pfRevokedTokenTestRepo) {
    return globalAuthSecurity.__pfRevokedTokenTestRepo;
  }
  return isSupabaseRestConfigured() ? supabaseRevokedTokenRepo : null;
}
async function revokeAccessToken(token, expSeconds, userId) {
  if (!token) return;
  pruneRevokedTokens();
  const now = Date.now();
  const fallbackMs = now + 24 * 60 * 60 * 1e3;
  const expiresAt = typeof expSeconds === "number" && Number.isFinite(expSeconds) ? Math.max(now + 6e4, expSeconds * 1e3) : fallbackMs;
  const tokenHash = hashToken(token);
  revokedTokens.set(tokenHash, expiresAt);
  const repo = getActiveRevokedRepo();
  if (repo) {
    await repo.upsertRevokedToken({
      tokenHash,
      userId: userId ?? null,
      expiresAtIso: new Date(expiresAt).toISOString(),
      revokedAtIso: new Date(now).toISOString()
    });
  }
}
async function isAccessTokenRevoked(token) {
  pruneRevokedTokens();
  const tokenHash = hashToken(token);
  const expiresAt = revokedTokens.get(tokenHash);
  if (expiresAt && expiresAt > Date.now()) {
    return true;
  }
  const repo = getActiveRevokedRepo();
  if (repo) {
    try {
      const row = await repo.findValidRevokedToken(tokenHash, (/* @__PURE__ */ new Date()).toISOString());
      if (row) {
        const parsedExp = Date.parse(row.expiresAtIso);
        if (Number.isFinite(parsedExp) && parsedExp > Date.now()) {
          revokedTokens.set(tokenHash, parsedExp);
          return true;
        }
      }
    } catch {
    }
  }
  return false;
}
function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const token = match?.[1]?.trim();
  return token ? token : null;
}
function decodeJwtExpirySeconds(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payloadRaw = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(payloadRaw);
    return typeof payload.exp === "number" && Number.isFinite(payload.exp) ? payload.exp : null;
  } catch {
    return null;
  }
}
async function verifySupabaseJwtToken(token) {
  const flags = getSupabaseEnvFlags();
  if (!flags.urlConfigured || !flags.serviceRoleConfigured) {
    throw Object.assign(
      new Error(
        "Authentication service is not configured yet. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server environment secrets."
      ),
      { status: 503, code: "SUPABASE_NOT_CONFIGURED" }
    );
  }
  const supabase = getSupabaseAdminClient();
  const { data, error } = await supabase.auth.getUser(token);
  const user = data?.user;
  if (error || !user || !user.email) {
    return null;
  }
  const metaName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : typeof user.user_metadata?.name === "string" ? user.user_metadata.name : void 0;
  return {
    userId: user.id,
    email: user.email.toLowerCase(),
    emailConfirmed: Boolean(user.email_confirmed_at),
    displayName: metaName,
    exp: decodeJwtExpirySeconds(token) ?? void 0
  };
}
async function lookupRoleInDatabase(userId) {
  const flags = getSupabaseEnvFlags();
  if (flags.urlConfigured && flags.serviceRoleConfigured) {
    try {
      const client = getSupabaseAdminClient();
      const { data: profileRow } = await client.from("user_profiles").select("app_role").eq("id", userId).maybeSingle();
      const profileRole = profileRow?.app_role;
      if (profileRole === "super_admin" || profileRole === "admin" || profileRole === "user") {
        if (profileRole !== "user") return profileRole;
      }
      const { data: adminRow } = await client.from("admin_roles").select("role").eq("user_id", userId).maybeSingle();
      const adminRole = adminRow?.role;
      if (adminRole === "super_admin" || adminRole === "admin" || adminRole === "user") {
        return adminRole;
      }
      if (profileRole === "user") return "user";
    } catch {
    }
  }
  if (flags.dbUrlConfigured) {
    try {
      const pool = getSupabasePgPool();
      const profileRes = await pool.query(
        `SELECT app_role FROM public.user_profiles WHERE id = $1 LIMIT 1`,
        [userId]
      ).catch(() => null);
      const profileRole = profileRes?.rows[0]?.app_role;
      if (profileRole === "super_admin" || profileRole === "admin") {
        return profileRole;
      }
      const adminRes = await pool.query(
        `SELECT role FROM public.admin_roles WHERE user_id = $1 LIMIT 1`,
        [userId]
      ).catch(() => null);
      const adminRole = adminRes?.rows[0]?.role;
      if (adminRole === "super_admin" || adminRole === "admin" || adminRole === "user") {
        return adminRole;
      }
      if (profileRole === "user") return "user";
    } catch {
    }
  }
  return null;
}
async function resolveServerUserRole(claims, customRoleResolver) {
  if (customRoleResolver) {
    const custom = await customRoleResolver(claims);
    if (custom === "super_admin" || custom === "admin" || custom === "user") {
      return custom;
    }
  }
  const dbRole = await lookupRoleInDatabase(claims.userId);
  if (dbRole && dbRole !== "user") {
    return dbRole;
  }
  try {
    const existing = await getBillingRepository().getAdminRole(claims.userId);
    if (existing && (existing.role === "admin" || existing.role === "super_admin")) {
      return existing.role;
    }
  } catch {
  }
  if (claims.emailConfirmed && getConfiguredAdminEmails().has(claims.email.toLowerCase())) {
    return "admin";
  }
  return dbRole ?? "user";
}
function isAdminAuthUser(user) {
  return Boolean(user && (user.role === "admin" || user.role === "super_admin"));
}
function createAuthMiddlewares(options) {
  const verifyToken = options?.verifyToken ?? verifySupabaseJwtToken;
  const customRoleResolver = options?.resolveUserRole;
  const authenticateRequest = async (req) => {
    const token = extractBearerToken(req);
    if (!token) {
      throw Object.assign(
        new Error("Authentication required. Provide a valid Bearer access token."),
        { status: 401, code: "AUTH_REQUIRED" }
      );
    }
    if (await isAccessTokenRevoked(token)) {
      throw Object.assign(
        new Error("Session token has been revoked. Please sign in again."),
        { status: 401, code: "AUTH_TOKEN_REVOKED" }
      );
    }
    const jwtExp = decodeJwtExpirySeconds(token);
    if (jwtExp !== null && jwtExp * 1e3 <= Date.now()) {
      throw Object.assign(
        new Error("Access token has expired. Refresh your session or sign in again."),
        { status: 401, code: "AUTH_TOKEN_EXPIRED" }
      );
    }
    const claims = await verifyToken(token);
    if (!claims || !claims.userId || !claims.email) {
      throw Object.assign(
        new Error("Invalid or expired authentication token."),
        { status: 401, code: "AUTH_INVALID_TOKEN" }
      );
    }
    if (typeof claims.exp === "number" && claims.exp * 1e3 <= Date.now()) {
      throw Object.assign(
        new Error("Access token has expired. Refresh your session or sign in again."),
        { status: 401, code: "AUTH_TOKEN_EXPIRED" }
      );
    }
    const role = await resolveServerUserRole(claims, customRoleResolver);
    const account = await ensureUserBillingAccount({
      userId: claims.userId,
      email: claims.email,
      displayName: claims.displayName,
      emailConfirmed: claims.emailConfirmed,
      resolvedRole: role
    });
    const authUser = {
      userId: account.userId,
      email: account.email,
      emailConfirmed: claims.emailConfirmed,
      displayName: account.displayName,
      role: account.role,
      isAdmin: account.role === "admin" || account.role === "super_admin",
      token
    };
    req.authUser = authUser;
    return authUser;
  };
  const requireAuth = async (req, res, next) => {
    try {
      await authenticateRequest(req);
      next();
    } catch (err) {
      const e = err;
      res.status(e.status || 401).json({
        error: e.message || "Authentication required.",
        code: e.code || "AUTH_REQUIRED"
      });
    }
  };
  const requireAdmin = async (req, res, next) => {
    try {
      const user = req.authUser ?? await authenticateRequest(req);
      if (!user || !isAdminAuthUser(user)) {
        logSecurityEvent({
          eventType: "unauthorized_admin_access",
          userEmail: user?.email ?? null,
          ip: req.ip || req.socket.remoteAddress || "127.0.0.1",
          severity: "high",
          details: `Non-admin access attempt on ${req.method} ${req.originalUrl}`
        });
        res.status(403).json({
          error: "Administrator privileges required. Regular users cannot access admin controls.",
          code: "FORBIDDEN_ADMIN_ONLY"
        });
        return;
      }
      next();
    } catch (err) {
      const e = err;
      res.status(e.status || 401).json({
        error: e.message || "Authentication required.",
        code: e.code || "AUTH_REQUIRED"
      });
    }
  };
  return {
    requireAuth,
    requireAdmin
  };
}

// server/oauthHelpers.ts
var import_node_crypto5 = __toESM(require("node:crypto"), 1);

// server/services/cryptoService.ts
var import_node_crypto4 = __toESM(require("node:crypto"), 1);
var ENVELOPE_PREFIX = "enc:v1:";
var ALGORITHM = "aes-256-gcm";
var IV_LENGTH_BYTES = 12;
var AUTH_TAG_LENGTH_BYTES = 16;
var HKDF_SALT = Buffer.from("projectforge-secrets-v1", "utf8");
var HKDF_INFO = Buffer.from("aes-256-gcm-field-encryption", "utf8");
function parseMasterKeyMaterial() {
  const raw = process.env.ENCRYPTION_SECRET?.trim() || "";
  if (!raw) {
    throw Object.assign(
      new Error(
        "Server encryption key is not configured. Set ENCRYPTION_SECRET in server environment secrets before storing or reading encrypted credentials."
      ),
      {
        code: "ENCRYPTION_NOT_CONFIGURED",
        status: 503
      }
    );
  }
  let keyInput;
  if (/^[0-9a-f]{64}$/i.test(raw)) {
    keyInput = Buffer.from(raw, "hex");
  } else if (/^[A-Za-z0-9+/=]{43,44}$/.test(raw)) {
    const decoded = Buffer.from(raw, "base64");
    keyInput = decoded.length === 32 ? decoded : Buffer.from(raw, "utf8");
  } else {
    if (raw.length < 32) {
      throw Object.assign(
        new Error(
          "ENCRYPTION_SECRET must be at least 32 characters (or a 64-char hex / 32-byte base64 key)."
        ),
        {
          code: "ENCRYPTION_KEY_TOO_WEAK",
          status: 500
        }
      );
    }
    keyInput = Buffer.from(raw, "utf8");
  }
  const derived = import_node_crypto4.default.hkdfSync("sha256", keyInput, HKDF_SALT, HKDF_INFO, 32);
  return Buffer.from(derived);
}
function isEncryptionConfigured() {
  try {
    parseMasterKeyMaterial();
    return true;
  } catch {
    return false;
  }
}
function isEncryptedPayload(value) {
  if (typeof value !== "string" || !value.startsWith(ENVELOPE_PREFIX)) {
    return false;
  }
  const parts = value.slice(ENVELOPE_PREFIX.length).split(":");
  return parts.length === 3 && parts.every((p) => p.length > 0);
}
function encryptSecret(plaintext, aad) {
  const key = parseMasterKeyMaterial();
  if (typeof plaintext !== "string" || plaintext.length === 0) {
    throw Object.assign(new Error("Secret value to encrypt cannot be empty."), {
      code: "INVALID_SECRET_INPUT",
      status: 400
    });
  }
  const iv = import_node_crypto4.default.randomBytes(IV_LENGTH_BYTES);
  const cipher = import_node_crypto4.default.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES
  });
  if (aad) {
    cipher.setAAD(Buffer.from(aad, "utf8"));
  }
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final()
  ]);
  const tag = cipher.getAuthTag();
  return `${ENVELOPE_PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}
function decryptSecret(envelope, aad) {
  const key = parseMasterKeyMaterial();
  if (!isEncryptedPayload(envelope)) {
    throw Object.assign(new Error("Invalid or unencrypted secret payload."), {
      code: "INVALID_ENCRYPTED_PAYLOAD",
      status: 500
    });
  }
  const parts = envelope.slice(ENVELOPE_PREFIX.length).split(":");
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const tag = Buffer.from(tagB64, "base64url");
  const ciphertext = Buffer.from(dataB64, "base64url");
  if (iv.length !== IV_LENGTH_BYTES || tag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw Object.assign(new Error("Malformed encrypted payload parameters."), {
      code: "INVALID_ENCRYPTED_PAYLOAD",
      status: 500
    });
  }
  const decipher = import_node_crypto4.default.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES
  });
  if (aad) {
    decipher.setAAD(Buffer.from(aad, "utf8"));
  }
  decipher.setAuthTag(tag);
  try {
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw Object.assign(new Error("Failed to decrypt secret payload."), {
      code: "DECRYPTION_FAILED",
      status: 500
    });
  }
}
function getSecretLast4(plaintext) {
  const clean = plaintext.trim();
  if (clean.length <= 4) return "****";
  return clean.slice(-4);
}
function maskSecret(plaintext) {
  const clean = plaintext.trim();
  if (!clean) return "";
  if (clean.length <= 6) return "\u2022\u2022\u2022\u2022\u2022\u2022";
  return `${clean.slice(0, 2)}\u2022\u2022\u2022\u2022\u2022\u2022${clean.slice(-4)}`;
}

// server/oauthHelpers.ts
var STATE_TTL_MS = 10 * 60 * 1e3;
var MAX_PENDING_STATES = 1e3;
var SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
var MAX_SESSIONS = 5e3;
var globalStore = globalThis;
var pendingStates = globalStore.__oauthPendingStates ??= /* @__PURE__ */ new Map();
var sessions = globalStore.__oauthSessions ??= /* @__PURE__ */ new Map();
var STATE_COOKIE_NAME = "oauth_state_nonce";
var SESSION_COOKIE_NAME = "oauth_session";
function getAppUrl(req) {
  return getCanonicalAppUrl(req);
}
function isAllowedRequestOrigin(originHeader) {
  return isTrustedOrigin(originHeader);
}
function getRedirectUri(callbackPath = "/auth/callback", req) {
  return `${getAppUrl(req)}${callbackPath}`;
}
function sha256Hex(value) {
  return import_node_crypto5.default.createHash("sha256").update(value, "utf8").digest("hex");
}
function isSupabaseOAuthDbConfigured() {
  const flags = getSupabaseEnvFlags();
  return Boolean(flags.urlConfigured && flags.serviceRoleConfigured);
}
function createSupabaseOAuthAdapter() {
  return {
    async insertOAuthState({ state, userId, nonceHash, expiresAtIso }) {
      const client = getSupabaseAdminClient();
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      await client.from("oauth_states").delete().lt("expires_at", nowIso);
      const { error } = await client.from("oauth_states").insert({
        state,
        user_id: userId,
        provider: "github",
        nonce_hash: nonceHash,
        expires_at: expiresAtIso
      });
      if (error) {
        throw Object.assign(new Error(`Failed to persist OAuth state: ${error.message}`), {
          status: 500,
          code: "OAUTH_STATE_PERSIST_ERROR"
        });
      }
    },
    async consumeOAuthStateRow(state, nowIso) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("oauth_states").update({ consumed_at: nowIso }).eq("state", state).is("consumed_at", null).gt("expires_at", nowIso).select("user_id, nonce_hash, expires_at").maybeSingle();
      if (error || !data || !data.user_id) {
        return null;
      }
      return {
        userId: String(data.user_id),
        nonceHash: String(data.nonce_hash),
        expiresAt: String(data.expires_at)
      };
    },
    async upsertGitHubSession({ sessionIdHash, accessToken, user, ownerUserId, updatedAtIso }) {
      const client = getSupabaseAdminClient();
      const encrypted = encryptSecret(accessToken, `github_token:${ownerUserId}`);
      const { data: existing, error: fetchErr } = await client.from("github_integrations").select("id").eq("user_id", ownerUserId).is("project_id", null).maybeSingle();
      if (fetchErr) {
        throw Object.assign(new Error(`Failed to read GitHub integration: ${fetchErr.message}`), {
          status: 500,
          code: "GITHUB_SESSION_DB_ERROR"
        });
      }
      if (existing?.id) {
        const { error: updErr } = await client.from("github_integrations").update({
          github_login: user.login,
          avatar_url: user.avatarUrl || null,
          encrypted_access_token: encrypted,
          session_id_hash: sessionIdHash,
          updated_at: updatedAtIso
        }).eq("id", existing.id);
        if (updErr) {
          throw Object.assign(new Error(`Failed to update GitHub session: ${updErr.message}`), {
            status: 500,
            code: "GITHUB_SESSION_DB_ERROR"
          });
        }
        return;
      }
      const { error: insErr } = await client.from("github_integrations").insert({
        user_id: ownerUserId,
        project_id: null,
        github_login: user.login,
        avatar_url: user.avatarUrl || null,
        encrypted_access_token: encrypted,
        session_id_hash: sessionIdHash
      });
      if (insErr) {
        if (insErr.code === "23505") {
          const { error: retryErr } = await client.from("github_integrations").update({
            github_login: user.login,
            avatar_url: user.avatarUrl || null,
            encrypted_access_token: encrypted,
            session_id_hash: sessionIdHash,
            updated_at: updatedAtIso
          }).eq("user_id", ownerUserId).is("project_id", null);
          if (!retryErr) return;
        }
        throw Object.assign(new Error(`Failed to save GitHub session: ${insErr.message}`), {
          status: 500,
          code: "GITHUB_SESSION_DB_ERROR"
        });
      }
    },
    async findGitHubSessionByHash(sessionIdHash) {
      const client = getSupabaseAdminClient();
      const { data, error } = await client.from("github_integrations").select("user_id, github_login, avatar_url, encrypted_access_token").eq("session_id_hash", sessionIdHash).is("project_id", null).limit(1).maybeSingle();
      if (error || !data) return null;
      return {
        userId: String(data.user_id),
        githubLogin: String(data.github_login),
        avatarUrl: typeof data.avatar_url === "string" ? data.avatar_url : null,
        encryptedAccessToken: String(data.encrypted_access_token)
      };
    },
    async clearGitHubSessionByHash(sessionIdHash) {
      const client = getSupabaseAdminClient();
      await client.from("github_integrations").update({ session_id_hash: null }).eq("session_id_hash", sessionIdHash).is("project_id", null);
    },
    async clearGitHubSessionsForUser(ownerUserId) {
      const client = getSupabaseAdminClient();
      await client.from("github_integrations").update({ session_id_hash: null }).eq("user_id", ownerUserId).is("project_id", null);
    }
  };
}
var supabaseOAuthAdapter = createSupabaseOAuthAdapter();
function getActivePersistenceAdapter() {
  if (globalStore.__oauthTestAdapter) return globalStore.__oauthTestAdapter;
  return isSupabaseOAuthDbConfigured() ? supabaseOAuthAdapter : null;
}
async function createOAuthState(ownerUserId) {
  const now = Date.now();
  const state = import_node_crypto5.default.randomBytes(32).toString("hex");
  const nonce = import_node_crypto5.default.randomBytes(32).toString("hex");
  const nonceHash = sha256Hex(nonce);
  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    await adapter.insertOAuthState({
      state,
      userId: ownerUserId,
      nonceHash,
      expiresAtIso: new Date(now + STATE_TTL_MS).toISOString()
    });
    return { state, nonce };
  }
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  pendingStates.set(state, {
    nonceHash,
    ownerUserId,
    expiresAt: now + STATE_TTL_MS
  });
  return { state, nonce };
}
async function consumeOAuthState(incomingState, cookieNonce) {
  if (!incomingState || !cookieNonce) return { valid: false };
  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    const row = await adapter.consumeOAuthStateRow(incomingState, (/* @__PURE__ */ new Date()).toISOString());
    if (!row) return { valid: false };
    const expectedBuf2 = Buffer.from(row.nonceHash, "utf8");
    const actualBuf2 = Buffer.from(sha256Hex(cookieNonce), "utf8");
    const valid2 = expectedBuf2.length === actualBuf2.length && import_node_crypto5.default.timingSafeEqual(expectedBuf2, actualBuf2);
    if (!valid2) return { valid: false };
    return { valid: true, ownerUserId: row.userId };
  }
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false };
  const expectedBuf = Buffer.from(entry.nonceHash, "utf8");
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), "utf8");
  const valid = expectedBuf.length === actualBuf.length && import_node_crypto5.default.timingSafeEqual(expectedBuf, actualBuf);
  if (!valid) return { valid: false };
  return { valid: true, ownerUserId: entry.ownerUserId };
}
async function saveSessionToken(sessionId, accessToken, user, ownerUserId) {
  const now = Date.now();
  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    await adapter.upsertGitHubSession({
      sessionIdHash: sha256Hex(sessionId),
      accessToken,
      user,
      ownerUserId,
      updatedAtIso: new Date(now).toISOString()
    });
    return;
  }
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    accessToken,
    user,
    ownerUserId,
    expiresAt: now + SESSION_TTL_MS
  });
}
async function getSessionEntry(sessionId) {
  if (!sessionId) return null;
  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    const row = await adapter.findGitHubSessionByHash(sha256Hex(sessionId));
    if (!row) return null;
    try {
      const accessToken = decryptSecret(row.encryptedAccessToken, `github_token:${row.userId}`);
      return {
        accessToken,
        user: {
          login: row.githubLogin,
          name: row.githubLogin,
          avatarUrl: row.avatarUrl || "",
          htmlUrl: `https://github.com/${row.githubLogin}`
        },
        ownerUserId: row.userId,
        expiresAt: Date.now() + SESSION_TTL_MS
      };
    } catch {
      return null;
    }
  }
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}
async function getSessionEntryForUser(sessionId, ownerUserId) {
  if (!sessionId) return { entry: null, forbidden: false };
  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    const row = await adapter.findGitHubSessionByHash(sha256Hex(sessionId));
    if (!row) return { entry: null, forbidden: false };
    if (row.userId !== ownerUserId) {
      return { entry: null, forbidden: true };
    }
    try {
      const accessToken = decryptSecret(row.encryptedAccessToken, `github_token:${row.userId}`);
      return {
        entry: {
          accessToken,
          user: {
            login: row.githubLogin,
            name: row.githubLogin,
            avatarUrl: row.avatarUrl || "",
            htmlUrl: `https://github.com/${row.githubLogin}`
          },
          ownerUserId: row.userId,
          expiresAt: Date.now() + SESSION_TTL_MS
        },
        forbidden: false
      };
    } catch {
      return { entry: null, forbidden: false };
    }
  }
  const entry = await getSessionEntry(sessionId);
  if (!entry) return { entry: null, forbidden: false };
  if (entry.ownerUserId !== ownerUserId) {
    return { entry: null, forbidden: true };
  }
  return { entry, forbidden: false };
}
async function deleteSessionToken(sessionId) {
  if (!sessionId) return;
  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    await adapter.clearGitHubSessionByHash(sha256Hex(sessionId));
    return;
  }
  sessions.delete(sessionId);
}
async function deleteSessionTokensForUser(ownerUserId) {
  const adapter = getActivePersistenceAdapter();
  if (adapter) {
    await adapter.clearGitHubSessionsForUser(ownerUserId);
    return;
  }
  for (const [sid, entry] of sessions.entries()) {
    if (entry.ownerUserId === ownerUserId) {
      sessions.delete(sid);
    }
  }
}
function renderOAuthCallbackHtml(success, errorMessage) {
  const payload = success ? { type: "OAUTH_AUTH_SUCCESS" } : { type: "OAUTH_AUTH_ERROR", error: errorMessage || "Authentication failed" };
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const statusText = success ? "Authentication successful. This window will close automatically." : "Authentication failed. You can close this window and try again.";
  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>GitHub OAuth Callback</title></head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

// server/previewBundler.ts
var import_fs = __toESM(require("fs"), 1);
var import_path2 = __toESM(require("path"), 1);
var esbuild = __toESM(require("esbuild"), 1);
var import_tailwindcss = require("tailwindcss");
var cachedVendorScript = null;
var cachedTailwindBase = null;
async function getVendorRuntimeScript() {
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
      loader: "ts"
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    minify: true,
    define: {
      "process.env.NODE_ENV": '"production"'
    }
  });
  cachedVendorScript = result.outputFiles[0]?.text ?? "";
  return cachedVendorScript;
}
function getTailwindIndexCss() {
  if (cachedTailwindBase) return cachedTailwindBase;
  const twPath = import_path2.default.resolve(process.cwd(), "node_modules/tailwindcss/index.css");
  cachedTailwindBase = import_fs.default.existsSync(twPath) ? import_fs.default.readFileSync(twPath, "utf8") : "";
  return cachedTailwindBase;
}
function extractCandidateClasses(files) {
  const candidates = /* @__PURE__ */ new Set();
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
function normalizePath(p) {
  return p.replace(/^\/+/, "").replace(/\\/g, "/");
}
function resolveVirtualImport(importer, specifier, fileMap) {
  if (!specifier.startsWith(".") && !specifier.startsWith("@/")) {
    return null;
  }
  let basePath;
  if (specifier.startsWith("@/")) {
    const clean = specifier.slice(2);
    basePath = clean.startsWith("src/") ? clean : `src/${clean}`;
  } else {
    const importerDir = importer.includes("/") ? importer.slice(0, importer.lastIndexOf("/")) : "";
    basePath = normalizePath(import_path2.default.posix.join(importerDir, specifier));
  }
  const candidates = [
    basePath,
    `${basePath}.tsx`,
    `${basePath}.ts`,
    `${basePath}.jsx`,
    `${basePath}.js`,
    `${basePath}.css`,
    `${basePath}/index.tsx`,
    `${basePath}/index.ts`
  ];
  for (const candidate of candidates) {
    if (fileMap.has(candidate)) {
      return candidate;
    }
  }
  return null;
}
function findEntryFile(fileMap) {
  const preferred = [
    "src/App.tsx",
    "src/app/page.tsx",
    "src/Dashboard.tsx",
    "src/main.tsx",
    "App.tsx"
  ];
  for (const candidate of preferred) {
    if (fileMap.has(candidate)) return candidate;
  }
  for (const key of fileMap.keys()) {
    if (/\.(tsx|jsx)$/.test(key)) return key;
  }
  return null;
}
async function bundleProjectPreview(inputFiles) {
  if (!Array.isArray(inputFiles) || inputFiles.length === 0) {
    return { ok: false, error: "Project has no source files to preview." };
  }
  if (inputFiles.length > 60) {
    return { ok: false, error: "Preview bundler supports up to 60 workspace files." };
  }
  const totalBytes = inputFiles.reduce((acc, f) => acc + (f.content?.length ?? 0), 0);
  if (totalBytes > 1024 * 1024) {
    return { ok: false, error: "Workspace size exceeds the 1 MB browser preview bundle limit." };
  }
  const fileMap = /* @__PURE__ */ new Map();
  const customCssParts = [];
  for (const file of inputFiles) {
    const cleanPath = normalizePath(file.path);
    fileMap.set(cleanPath, file.content ?? "");
    if (cleanPath.endsWith(".css")) {
      const stripped = (file.content ?? "").replace(/@import\s+["']tailwindcss["'];?/g, "").replace(/@custom-variant[^;]+;/g, "");
      customCssParts.push(stripped);
    }
  }
  const entryPath = findEntryFile(fileMap);
  if (!entryPath) {
    return {
      ok: false,
      error: "No React entry component found (expected src/App.tsx or a .tsx component)."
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
  const ALLOWED_EXTERNALS = /* @__PURE__ */ new Set([
    "react",
    "react-dom",
    "react-dom/client",
    "react/jsx-runtime",
    "lucide-react"
  ]);
  const virtualFsPlugin = {
    name: "projectforge-virtual-fs",
    setup(build2) {
      build2.onResolve({ filter: /.*/ }, (args) => {
        if (args.path === "__pf_virtual_entry__") {
          return { path: "__pf_virtual_entry__", namespace: "pf-entry" };
        }
        if (ALLOWED_EXTERNALS.has(args.path)) {
          return { path: args.path, namespace: "pf-vendor" };
        }
        if (args.path.endsWith(".css")) {
          return { path: args.path, namespace: "pf-css-noop" };
        }
        const importer = args.importer === "__pf_virtual_entry__" ? "" : args.importer;
        const resolved = resolveVirtualImport(importer, args.path, fileMap);
        if (resolved) {
          return { path: resolved, namespace: "pf-vfs" };
        }
        return {
          errors: [
            {
              text: `Unsupported or missing module "${args.path}". The safe React preview sandbox currently supports local workspace files, React, and lucide-react.`
            }
          ]
        };
      });
      build2.onLoad({ filter: /.*/, namespace: "pf-entry" }, () => ({
        contents: virtualEntryCode,
        loader: "jsx"
      }));
      build2.onLoad({ filter: /.*/, namespace: "pf-vendor" }, (args) => ({
        contents: `module.exports = window.__PF_MODULES__[${JSON.stringify(args.path)}];`,
        loader: "js"
      }));
      build2.onLoad({ filter: /.*/, namespace: "pf-css-noop" }, () => ({
        contents: "",
        loader: "js"
      }));
      build2.onLoad({ filter: /.*/, namespace: "pf-vfs" }, (args) => {
        const content = fileMap.get(args.path) ?? "";
        let loader = "tsx";
        if (args.path.endsWith(".ts")) loader = "ts";
        else if (args.path.endsWith(".jsx")) loader = "jsx";
        else if (args.path.endsWith(".js")) loader = "js";
        else if (args.path.endsWith(".json")) loader = "json";
        return { contents: content, loader };
      });
    }
  };
  try {
    const [bundleResult, tailwindDesign] = await Promise.all([
      esbuild.build({
        entryPoints: ["__pf_virtual_entry__"],
        bundle: true,
        write: false,
        format: "iife",
        platform: "browser",
        jsx: "automatic",
        plugins: [virtualFsPlugin]
      }),
      (0, import_tailwindcss.compile)('@import "tailwindcss";', {
        loadStylesheet: async (id, base) => {
          if (id === "tailwindcss") {
            return { path: "tailwindcss/index.css", content: getTailwindIndexCss(), base: base || "/" };
          }
          return { path: id, content: "", base: base || "/" };
        }
      })
    ]);
    const appScript = bundleResult.outputFiles[0]?.text ?? "";
    const compiledCss = tailwindDesign.build(extractCandidateClasses(inputFiles));
    const safeScript = (code) => code.replace(/<\/script>/gi, "<\\/script>");
    const html = `<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>${compiledCss}
${customCssParts.join("\n")}</style>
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
      warnings: bundleResult.warnings.map((w) => w.text)
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to bundle preview.";
    return {
      ok: false,
      entryPath,
      error: message
    };
  }
}

// server/providers/databaseProvider.ts
function getRegisteredDatabaseProviders(supabaseConfigured) {
  return [
    {
      id: "supabase",
      name: "Supabase (Postgres + Auth + Storage)",
      description: "Default backend provider with Row Level Security, Auth Admin, and Storage buckets",
      available: true,
      configured: supabaseConfigured,
      optional: true,
      envVars: ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_DB_URL"]
    },
    {
      id: "postgresql",
      name: "Managed PostgreSQL",
      description: "Direct PostgreSQL cluster integration (extensible provider adapter)",
      available: false,
      configured: false,
      optional: true,
      envVars: ["DATABASE_URL"]
    },
    {
      id: "neon",
      name: "Neon Serverless Postgres",
      description: "Branchable serverless Postgres adapter (extensible provider slot)",
      available: false,
      configured: false,
      optional: true,
      envVars: ["NEON_DATABASE_URL"]
    }
  ];
}

// server/providers/supabaseProvider.ts
var supabaseProviderAdapter = {
  id: "supabase",
  name: "Supabase",
  async getStatus() {
    return getSupabaseConnectionStatus(false);
  },
  async testConnection() {
    return getSupabaseConnectionStatus(true);
  }
};

// server/services/authService.ts
async function listSupabaseUsers() {
  const client = getSupabaseAdminClient();
  const { data, error } = await client.auth.admin.listUsers({ page: 1, perPage: 50 });
  if (error) {
    throw Object.assign(new Error(error.message), { status: 502 });
  }
  return (data.users ?? []).map((u) => ({
    id: u.id,
    email: u.email ?? "unknown",
    provider: u.app_metadata?.provider || "email",
    createdAt: u.created_at ? u.created_at.slice(0, 10) : "",
    lastSignIn: u.last_sign_in_at ? u.last_sign_in_at.replace("T", " ").slice(0, 19) + " UTC" : "Never",
    status: u.email_confirmed_at ? "Verified" : "Pending"
  }));
}
async function createSupabaseUser(params) {
  const email = params.email.trim();
  if (!email || !email.includes("@")) {
    throw Object.assign(new Error("Valid email address is required."), { status: 400 });
  }
  if (!params.password || params.password.length < 8) {
    throw Object.assign(new Error("Password must be at least 8 characters long."), { status: 400 });
  }
  const client = getSupabaseAdminClient();
  const { data, error } = await client.auth.admin.createUser({
    email,
    password: params.password,
    email_confirm: params.emailConfirm ?? true
  });
  if (error || !data.user) {
    throw Object.assign(new Error(error?.message || "Failed to create user."), { status: 400 });
  }
  return {
    id: data.user.id,
    email: data.user.email ?? email,
    provider: "email",
    createdAt: data.user.created_at ? data.user.created_at.slice(0, 10) : "",
    lastSignIn: "Never",
    status: data.user.email_confirmed_at ? "Verified" : "Pending"
  };
}
async function updateSupabaseUserPassword(userId, newPassword) {
  if (!userId.trim()) {
    throw Object.assign(new Error("User ID is required."), { status: 400 });
  }
  if (!newPassword || newPassword.length < 8) {
    throw Object.assign(new Error("New password must be at least 8 characters."), { status: 400 });
  }
  const client = getSupabaseAdminClient();
  const { error } = await client.auth.admin.updateUserById(userId.trim(), {
    password: newPassword
  });
  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  return { updated: true };
}
async function deleteSupabaseUser(userId, approved) {
  if (!approved) {
    throw Object.assign(new Error("Approval required before deleting an authentication user."), {
      code: "DESTRUCTIVE_APPROVAL_REQUIRED",
      status: 409
    });
  }
  const client = getSupabaseAdminClient();
  const { error } = await client.auth.admin.deleteUser(userId.trim());
  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  return { deleted: true };
}

// server/services/databaseService.ts
var ALLOWED_TYPES = /* @__PURE__ */ new Set([
  "uuid",
  "text",
  "varchar(255)",
  "varchar(64)",
  "varchar(7)",
  "integer",
  "bigint",
  "numeric",
  "boolean",
  "timestamptz",
  "date",
  "jsonb"
]);
var apiUsageMap = /* @__PURE__ */ new Map();
function recordApiUsage(endpoint, method, latencyMs, isError) {
  const key = `${method.toUpperCase()} ${endpoint}`;
  const existing = apiUsageMap.get(key);
  const now = (/* @__PURE__ */ new Date()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  if (!existing) {
    apiUsageMap.set(key, {
      endpoint,
      method: method.toUpperCase(),
      requests: 1,
      errors: isError ? 1 : 0,
      totalLatencyMs: latencyMs,
      avgLatencyMs: Math.round(latencyMs),
      lastCalledAt: now
    });
    return;
  }
  const nextReq = existing.requests + 1;
  const nextLatency = existing.totalLatencyMs + latencyMs;
  existing.requests = nextReq;
  existing.errors += isError ? 1 : 0;
  existing.totalLatencyMs = nextLatency;
  existing.avgLatencyMs = Math.round(nextLatency / nextReq);
  existing.lastCalledAt = now;
}
function getApiUsageMetrics() {
  return Array.from(apiUsageMap.values()).map(({ totalLatencyMs: _omit, ...rest }) => rest);
}
function assertSqlIdentifier(identifier, label = "identifier") {
  const trimmed = identifier.trim();
  if (!/^[a-z_][a-z0-9_]{0,62}$/i.test(trimmed)) {
    throw Object.assign(
      new Error(`Invalid ${label} "${identifier}". Use letters, numbers, and underscores only.`),
      { status: 400 }
    );
  }
  return trimmed;
}
function normalizeSqlColumnType(rawType) {
  const normalized = rawType.trim().toLowerCase();
  if (ALLOWED_TYPES.has(normalized)) return normalized;
  if (/^varchar\(\d{1,4}\)$/.test(normalized)) return normalized;
  throw Object.assign(new Error(`Unsupported column type "${rawType}".`), { status: 400 });
}
function sanitizeDefaultExpression(rawDefault) {
  if (!rawDefault || !rawDefault.trim()) return null;
  const val = rawDefault.trim();
  if (/^(gen_random_uuid\(\)|now\(\)|true|false|null)$/i.test(val)) return val;
  if (/^-?\d+(\.\d+)?$/.test(val)) return val;
  if (/^'[^']*'$/.test(val)) return val;
  if (/^[a-z0-9_ .-]{1,80}$/i.test(val)) {
    return `'${val.replace(/'/g, "''")}'`;
  }
  throw Object.assign(
    new Error(`Unsupported default expression "${rawDefault}". Use a literal, now(), or gen_random_uuid().`),
    { status: 400 }
  );
}
function quoteIdent(id) {
  return `"${id.replace(/"/g, '""')}"`;
}
function buildCreateTableDdl(params) {
  const schema = assertSqlIdentifier(params.schema, "schema name");
  const tableName = assertSqlIdentifier(params.tableName, "table name");
  if (!Array.isArray(params.columns) || params.columns.length === 0) {
    throw Object.assign(new Error("Table must contain at least one column."), { status: 400 });
  }
  const colDefs = params.columns.map((col) => {
    const colName = assertSqlIdentifier(col.name, "column name");
    const colType = normalizeSqlColumnType(col.type);
    const parts = [`  ${quoteIdent(colName)} ${colType}`];
    if (col.isPrimary) parts.push("PRIMARY KEY");
    if (!col.nullable && !col.isPrimary) parts.push("NOT NULL");
    if (col.unique && !col.isPrimary) parts.push("UNIQUE");
    const def = sanitizeDefaultExpression(col.defaultValue);
    if (def) parts.push(`DEFAULT ${def}`);
    if (col.referencesTable && col.referencesColumn) {
      const refTbl = assertSqlIdentifier(col.referencesTable, "referenced table");
      const refCol = assertSqlIdentifier(col.referencesColumn, "referenced column");
      const onDelete = col.onDelete && ["CASCADE", "SET NULL", "RESTRICT"].includes(col.onDelete) ? ` ON DELETE ${col.onDelete}` : "";
      parts.push(`REFERENCES ${quoteIdent(schema)}.${quoteIdent(refTbl)}(${quoteIdent(refCol)})${onDelete}`);
    }
    return parts.join(" ");
  });
  const statements = [
    `CREATE SCHEMA IF NOT EXISTS ${quoteIdent(schema)};`,
    `CREATE TABLE ${quoteIdent(schema)}.${quoteIdent(tableName)} (
${colDefs.join(",\n")}
);`
  ];
  if (params.rlsEnabled) {
    statements.push(`ALTER TABLE ${quoteIdent(schema)}.${quoteIdent(tableName)} ENABLE ROW LEVEL SECURITY;`);
  }
  return statements.join("\n\n");
}
async function listLiveSchemaTables(schemaFilter) {
  const pool = getSupabasePgPool();
  const targetSchema = schemaFilter ? assertSqlIdentifier(schemaFilter, "schema") : null;
  const tablesQuery = targetSchema ? `SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema = $1 AND table_type = 'BASE TABLE' ORDER BY table_name` : `SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'auth', 'storage', 'realtime', 'supabase_functions', 'extensions', 'vault') AND table_type = 'BASE TABLE' ORDER BY table_schema, table_name`;
  const tablesRes = targetSchema ? await pool.query(tablesQuery, [targetSchema]) : await pool.query(tablesQuery);
  const tables = [];
  for (const row of tablesRes.rows) {
    const colRes = await pool.query(
      `SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = $2
       ORDER BY ordinal_position`,
      [row.table_schema, row.table_name]
    );
    const previewRes = await pool.query(
      `SELECT * FROM ${quoteIdent(row.table_schema)}.${quoteIdent(row.table_name)} LIMIT 50`
    );
    tables.push({
      id: `live_${row.table_schema}_${row.table_name}`,
      schema: row.table_schema,
      name: row.table_name,
      rowCount: previewRes.rows.length,
      sizeLabel: "Live",
      rlsEnabled: true,
      columns: colRes.rows.map((c) => ({
        name: c.column_name,
        type: c.data_type,
        nullable: c.is_nullable === "YES",
        isPrimary: c.column_name === "id",
        defaultValue: c.column_default ?? void 0
      })),
      rows: previewRes.rows
    });
  }
  return tables;
}
async function executeLiveCreateTable(params) {
  const ddl = buildCreateTableDdl(params);
  const pool = getSupabasePgPool();
  await pool.query(ddl);
  return { ddl };
}
async function executeLiveRenameTable(schema, oldName, newName) {
  const safeSchema = assertSqlIdentifier(schema, "schema");
  const safeOld = assertSqlIdentifier(oldName, "current table name");
  const safeNew = assertSqlIdentifier(newName, "new table name");
  const ddl = `ALTER TABLE ${quoteIdent(safeSchema)}.${quoteIdent(safeOld)} RENAME TO ${quoteIdent(safeNew)};`;
  const pool = getSupabasePgPool();
  await pool.query(ddl);
  return { ddl };
}
async function executeLiveDropTable(schema, tableName, approved) {
  if (!approved) {
    throw Object.assign(
      new Error("Approval is required before dropping a database table."),
      { code: "DESTRUCTIVE_APPROVAL_REQUIRED", status: 409 }
    );
  }
  const safeSchema = assertSqlIdentifier(schema, "schema");
  const safeTable = assertSqlIdentifier(tableName, "table name");
  const ddl = `DROP TABLE IF EXISTS ${quoteIdent(safeSchema)}.${quoteIdent(safeTable)} CASCADE;`;
  const pool = getSupabasePgPool();
  await pool.query(ddl);
  return { ddl };
}
async function executeLiveAddColumn(schema, tableName, column) {
  const safeSchema = assertSqlIdentifier(schema, "schema");
  const safeTable = assertSqlIdentifier(tableName, "table name");
  const safeCol = assertSqlIdentifier(column.name, "column name");
  const colType = normalizeSqlColumnType(column.type);
  const parts = [`ALTER TABLE ${quoteIdent(safeSchema)}.${quoteIdent(safeTable)} ADD COLUMN ${quoteIdent(safeCol)} ${colType}`];
  if (!column.nullable) parts.push("NOT NULL");
  if (column.unique) parts.push("UNIQUE");
  const def = sanitizeDefaultExpression(column.defaultValue);
  if (def) parts.push(`DEFAULT ${def}`);
  const ddl = `${parts.join(" ")};`;
  const pool = getSupabasePgPool();
  await pool.query(ddl);
  return { ddl };
}
async function executeLiveInsertRow(schema, tableName, row) {
  const safeSchema = assertSqlIdentifier(schema, "schema");
  const safeTable = assertSqlIdentifier(tableName, "table name");
  const entries = Object.entries(row).filter(([, v]) => v !== void 0);
  if (entries.length === 0) {
    throw Object.assign(new Error("Row payload cannot be empty."), { status: 400 });
  }
  const cols = entries.map(([k]) => quoteIdent(assertSqlIdentifier(k, "column name")));
  const placeholders = entries.map((_, idx) => `$${idx + 1}`);
  const values = entries.map(([, v]) => v);
  const sql = `INSERT INTO ${quoteIdent(safeSchema)}.${quoteIdent(safeTable)} (${cols.join(", ")}) VALUES (${placeholders.join(", ")}) RETURNING *;`;
  const pool = getSupabasePgPool();
  const res = await pool.query(sql, values);
  return { row: res.rows[0] };
}
async function executeLiveUpdateRow(schema, tableName, pkColumn, pkValue, updates) {
  const safeSchema = assertSqlIdentifier(schema, "schema");
  const safeTable = assertSqlIdentifier(tableName, "table name");
  const safePk = assertSqlIdentifier(pkColumn, "primary key column");
  const entries = Object.entries(updates).filter(([k, v]) => k !== safePk && v !== void 0);
  if (entries.length === 0) {
    throw Object.assign(new Error("No columns provided to update."), { status: 400 });
  }
  const assignments = entries.map(
    ([k], idx) => `${quoteIdent(assertSqlIdentifier(k, "column name"))} = $${idx + 1}`
  );
  const values = [...entries.map(([, v]) => v), pkValue];
  const sql = `UPDATE ${quoteIdent(safeSchema)}.${quoteIdent(safeTable)} SET ${assignments.join(", ")} WHERE ${quoteIdent(safePk)} = $${values.length} RETURNING *;`;
  const pool = getSupabasePgPool();
  const res = await pool.query(sql, values);
  return { row: res.rows[0] };
}
async function executeLiveDeleteRow(schema, tableName, pkColumn, pkValue, approved) {
  if (!approved) {
    throw Object.assign(new Error("Confirmation required before deleting a record."), {
      code: "DESTRUCTIVE_APPROVAL_REQUIRED",
      status: 409
    });
  }
  const safeSchema = assertSqlIdentifier(schema, "schema");
  const safeTable = assertSqlIdentifier(tableName, "table name");
  const safePk = assertSqlIdentifier(pkColumn, "primary key column");
  const sql = `DELETE FROM ${quoteIdent(safeSchema)}.${quoteIdent(safeTable)} WHERE ${quoteIdent(safePk)} = $1;`;
  const pool = getSupabasePgPool();
  await pool.query(sql, [pkValue]);
  return { deleted: true };
}

// server/services/githubService.ts
var GITHUB_API_BASE = "https://api.github.com";
var SAFE_SEGMENT_RE = /^[A-Za-z0-9._-]+$/;
var SAFE_BRANCH_RE = /^[A-Za-z0-9._/-]{1,180}$/;
function assertRepoSegment(value, label) {
  const trimmed = value.trim();
  if (!trimmed || !SAFE_SEGMENT_RE.test(trimmed) || trimmed === "." || trimmed === "..") {
    throw Object.assign(new Error(`Invalid ${label} name.`), { status: 400 });
  }
  return trimmed;
}
function assertBranchName(value) {
  const trimmed = value.trim().replace(/^refs\/heads\//, "");
  if (!trimmed || !SAFE_BRANCH_RE.test(trimmed) || trimmed.includes("..") || trimmed.startsWith("/") || trimmed.endsWith("/") || trimmed.endsWith(".lock")) {
    throw Object.assign(new Error("Invalid Git branch name."), { status: 400 });
  }
  return trimmed;
}
function sanitizeRepoFilePath(rawPath) {
  const clean = rawPath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.includes("..") || clean.includes("\0")) {
    throw Object.assign(new Error(`Invalid file path: ${rawPath}`), { status: 400 });
  }
  return clean;
}
async function githubRequest(token, path6, init = {}) {
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "ProjectForge-AI"
  };
  if (init.body) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(`${GITHUB_API_BASE}${path6}`, {
    ...init,
    headers: { ...headers, ...init.headers }
  });
  if (res.status === 204) {
    return {};
  }
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = payload.errors?.[0]?.message ? `${payload.message || "GitHub API error"}: ${payload.errors[0].message}` : payload.message || `GitHub API returned ${res.status}`;
    throw Object.assign(new Error(detail), {
      status: res.status === 401 ? 401 : res.status >= 400 && res.status < 500 ? res.status : 502,
      code: res.status === 401 ? "GITHUB_UNAUTHORIZED" : "GITHUB_API_ERROR"
    });
  }
  return payload;
}
async function fetchGitHubUser(token) {
  const user = await githubRequest(token, "/user");
  return {
    login: user.login,
    name: user.name || user.login,
    avatarUrl: user.avatar_url || "",
    htmlUrl: user.html_url || `https://github.com/${user.login}`
  };
}
function mapRepo(r) {
  return {
    id: String(r.id),
    name: r.name,
    fullName: r.full_name,
    owner: r.owner.login,
    description: r.description || "",
    visibility: r.private ? "Private" : "Public",
    defaultBranch: r.default_branch || "main",
    language: r.language || "TypeScript",
    updatedAt: r.updated_at ? r.updated_at.slice(0, 10) : "",
    htmlUrl: r.html_url,
    openIssues: r.open_issues_count ?? 0,
    stargazersCount: r.stargazers_count ?? 0
  };
}
async function listUserRepositories(token) {
  const repos = await githubRequest(
    token,
    "/user/repos?sort=updated&per_page=50&affiliation=owner,collaborator,organization_member"
  );
  return repos.map(mapRepo);
}
async function createGitHubRepository(token, params) {
  const name = assertRepoSegment(params.name, "repository");
  const created = await githubRequest(token, "/user/repos", {
    method: "POST",
    body: JSON.stringify({
      name,
      description: params.description?.trim() || "Created with ProjectForge AI",
      private: Boolean(params.isPrivate),
      auto_init: params.autoInit ?? true
    })
  });
  return mapRepo(created);
}
async function importGitHubRepository(token, fullNameInput) {
  const cleaned = fullNameInput.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
  const parts = cleaned.split("/");
  if (parts.length !== 2) {
    throw Object.assign(
      new Error("Provide a valid repository identifier in owner/repo format or GitHub URL."),
      { status: 400 }
    );
  }
  const owner = assertRepoSegment(parts[0], "owner");
  const repo = assertRepoSegment(parts[1], "repository");
  const found = await githubRequest(token, `/repos/${owner}/${repo}`);
  return mapRepo(found);
}
async function listRepoBranches(token, ownerRaw, repoRaw) {
  const owner = assertRepoSegment(ownerRaw, "owner");
  const repo = assertRepoSegment(repoRaw, "repository");
  const branches = await githubRequest(token, `/repos/${owner}/${repo}/branches?per_page=100`);
  return branches.map((b) => ({
    name: b.name,
    sha: b.commit.sha,
    protected: Boolean(b.protected)
  }));
}
async function createRepoBranch(token, ownerRaw, repoRaw, branchNameRaw, fromBranchRaw) {
  const owner = assertRepoSegment(ownerRaw, "owner");
  const repo = assertRepoSegment(repoRaw, "repository");
  const branchName = assertBranchName(branchNameRaw);
  const fromBranch = assertBranchName(fromBranchRaw);
  const sourceRef = await githubRequest(
    token,
    `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(fromBranch)}`
  );
  await githubRequest(token, `/repos/${owner}/${repo}/git/refs`, {
    method: "POST",
    body: JSON.stringify({
      ref: `refs/heads/${branchName}`,
      sha: sourceRef.object.sha
    })
  });
  return { name: branchName, sha: sourceRef.object.sha, protected: false };
}
async function deleteRepoBranch(token, ownerRaw, repoRaw, branchNameRaw, approved) {
  if (!approved) {
    throw Object.assign(
      new Error("Explicit confirmation is required before deleting a GitHub branch."),
      { status: 409, code: "DESTRUCTIVE_APPROVAL_REQUIRED" }
    );
  }
  const owner = assertRepoSegment(ownerRaw, "owner");
  const repo = assertRepoSegment(repoRaw, "repository");
  const branchName = assertBranchName(branchNameRaw);
  const repoInfo = await githubRequest(token, `/repos/${owner}/${repo}`);
  if (repoInfo.default_branch === branchName) {
    throw Object.assign(
      new Error(`Cannot delete default branch "${branchName}". Switch the default branch first.`),
      { status: 400 }
    );
  }
  await githubRequest(
    token,
    `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branchName)}`,
    { method: "DELETE" }
  );
  return { deleted: true, branch: branchName };
}
async function setDefaultBranch(token, ownerRaw, repoRaw, branchNameRaw) {
  const owner = assertRepoSegment(ownerRaw, "owner");
  const repo = assertRepoSegment(repoRaw, "repository");
  const branchName = assertBranchName(branchNameRaw);
  const updated = await githubRequest(token, `/repos/${owner}/${repo}`, {
    method: "PATCH",
    body: JSON.stringify({ default_branch: branchName })
  });
  return mapRepo(updated);
}
async function listRepoCommits(token, ownerRaw, repoRaw, branchRaw) {
  const owner = assertRepoSegment(ownerRaw, "owner");
  const repo = assertRepoSegment(repoRaw, "repository");
  const branch = assertBranchName(branchRaw);
  const commits = await githubRequest(
    token,
    `/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=25`
  );
  return commits.map((c) => {
    const authorDate = c.commit.author?.date;
    return {
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      message: c.commit.message.split("\n")[0] || "Commit",
      author: c.commit.author?.name || "GitHub User",
      timestamp: authorDate ? authorDate.replace("T", " ").slice(0, 16) + " UTC" : "",
      htmlUrl: c.html_url
    };
  });
}
async function compareRepoRefs(token, ownerRaw, repoRaw, baseRaw, headRaw) {
  const owner = assertRepoSegment(ownerRaw, "owner");
  const repo = assertRepoSegment(repoRaw, "repository");
  const base = assertBranchName(baseRaw);
  const head = assertBranchName(headRaw);
  const data = await githubRequest(
    token,
    `/repos/${owner}/${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`
  );
  return {
    status: data.status,
    aheadBy: data.ahead_by,
    behindBy: data.behind_by,
    totalCommits: data.total_commits,
    files: (data.files ?? []).map((f) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch
    })),
    commits: (data.commits ?? []).map((c) => ({
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      message: c.commit.message.split("\n")[0] || "Commit",
      author: c.commit.author?.name || "GitHub User",
      timestamp: c.commit.author?.date ? c.commit.author.date.replace("T", " ").slice(0, 16) + " UTC" : "",
      htmlUrl: c.html_url
    }))
  };
}
async function getRepoTree(token, ownerRaw, repoRaw, branchRaw) {
  const owner = assertRepoSegment(ownerRaw, "owner");
  const repo = assertRepoSegment(repoRaw, "repository");
  const branch = assertBranchName(branchRaw);
  const ref = await githubRequest(
    token,
    `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`
  ).catch((err) => {
    if (err.status === 404 || err.status === 409) {
      return null;
    }
    throw err;
  });
  if (!ref) {
    return { commitSha: "", treeSha: "", entries: [] };
  }
  const commit = await githubRequest(
    token,
    `/repos/${owner}/${repo}/git/commits/${ref.object.sha}`
  );
  const tree = await githubRequest(token, `/repos/${owner}/${repo}/git/trees/${commit.tree.sha}?recursive=1`);
  return {
    commitSha: commit.sha,
    treeSha: tree.sha,
    entries: (tree.tree ?? []).map((e) => ({
      path: e.path,
      type: e.type,
      sha: e.sha,
      size: e.size ?? 0
    }))
  };
}
async function getRepoFileContent(token, ownerRaw, repoRaw, filePathRaw, refRaw) {
  const owner = assertRepoSegment(ownerRaw, "owner");
  const repo = assertRepoSegment(repoRaw, "repository");
  const safePath = sanitizeRepoFilePath(filePathRaw);
  const encodedPath = safePath.split("/").map(encodeURIComponent).join("/");
  const ref = assertBranchName(refRaw);
  const data = await githubRequest(token, `/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`);
  const decoded = data.encoding === "base64" && data.content ? Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8") : data.content || "";
  return {
    path: data.path,
    sha: data.sha,
    content: decoded,
    size: data.size ?? decoded.length
  };
}
var SKIP_SYNC_PREFIXES = ["node_modules/", ".git/", "dist/"];
var MAX_PULL_FILES = 60;
var MAX_FILE_BYTES = 35e4;
async function pullBranchWorkspaceSnapshot(token, ownerRaw, repoRaw, branchRaw) {
  const treeInfo = await getRepoTree(token, ownerRaw, repoRaw, branchRaw);
  if (!treeInfo.commitSha) {
    return { commitSha: "", treeSha: "", files: [], skippedCount: 0 };
  }
  const owner = assertRepoSegment(ownerRaw, "owner");
  const repo = assertRepoSegment(repoRaw, "repository");
  const candidateBlobs = treeInfo.entries.filter(
    (e) => e.type === "blob" && !SKIP_SYNC_PREFIXES.some((prefix) => e.path.startsWith(prefix)) && e.size <= MAX_FILE_BYTES
  );
  const toFetch = candidateBlobs.slice(0, MAX_PULL_FILES);
  const skippedCount = Math.max(0, candidateBlobs.length - toFetch.length);
  const files = [];
  for (let i = 0; i < toFetch.length; i += 8) {
    const batch = toFetch.slice(i, i + 8);
    const results = await Promise.all(
      batch.map(async (blob) => {
        const blobData = await githubRequest(
          token,
          `/repos/${owner}/${repo}/git/blobs/${blob.sha}`
        );
        const buf = blobData.encoding === "base64" && blobData.content ? Buffer.from(blobData.content.replace(/\n/g, ""), "base64") : Buffer.from(blobData.content || "", "utf8");
        if (buf.includes(0)) return null;
        return {
          path: blob.path,
          sha: blob.sha,
          content: buf.toString("utf8")
        };
      })
    );
    for (const item of results) {
      if (item) files.push(item);
    }
  }
  return {
    commitSha: treeInfo.commitSha,
    treeSha: treeInfo.treeSha,
    files,
    skippedCount
  };
}
async function pushWorkspaceChanges(token, params) {
  const owner = assertRepoSegment(params.owner, "owner");
  const repo = assertRepoSegment(params.repo, "repository");
  const branch = assertBranchName(params.branch);
  const commitMessage = params.commitMessage.trim();
  if (!commitMessage) {
    throw Object.assign(new Error("Commit message is required."), { status: 400 });
  }
  const deletedPaths = (params.deletedPaths ?? []).map(sanitizeRepoFilePath);
  if (deletedPaths.length > 0 && !params.approvedDestructive) {
    throw Object.assign(
      new Error(
        `Explicit approval is required before deleting ${deletedPaths.length} file(s) from GitHub.`
      ),
      { status: 409, code: "DESTRUCTIVE_APPROVAL_REQUIRED" }
    );
  }
  const sanitizedFiles = params.files.map((f) => ({
    path: sanitizeRepoFilePath(f.path),
    content: f.content
  }));
  let parentCommitSha = null;
  let baseTreeSha = null;
  try {
    const ref = await githubRequest(
      token,
      `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`
    );
    parentCommitSha = ref.object.sha;
    if (params.expectedParentSha && params.expectedParentSha !== parentCommitSha) {
      throw Object.assign(
        new Error(
          `Remote branch "${branch}" has newer commits (${parentCommitSha.slice(0, 7)}) than your last sync (${params.expectedParentSha.slice(0, 7)}). Pull remote changes and resolve any conflicts first.`
        ),
        { status: 409, code: "SYNC_CONFLICT" }
      );
    }
    const parentCommit = await githubRequest(
      token,
      `/repos/${owner}/${repo}/git/commits/${parentCommitSha}`
    );
    baseTreeSha = parentCommit.tree.sha;
  } catch (err) {
    const e = err;
    if (e.code === "SYNC_CONFLICT") throw err;
    if (e.status !== 404 && e.status !== 409) throw err;
  }
  const syncedFileShas = {};
  const treeEntries = [];
  for (let i = 0; i < sanitizedFiles.length; i += 8) {
    const batch = sanitizedFiles.slice(i, i + 8);
    const createdBlobs = await Promise.all(
      batch.map(async (file) => {
        const blob = await githubRequest(
          token,
          `/repos/${owner}/${repo}/git/blobs`,
          {
            method: "POST",
            body: JSON.stringify({
              content: Buffer.from(file.content, "utf8").toString("base64"),
              encoding: "base64"
            })
          }
        );
        return { path: file.path, sha: blob.sha };
      })
    );
    for (const b of createdBlobs) {
      syncedFileShas[b.path] = b.sha;
      treeEntries.push({
        path: b.path,
        mode: "100644",
        type: "blob",
        sha: b.sha
      });
    }
  }
  for (const delPath of deletedPaths) {
    treeEntries.push({
      path: delPath,
      mode: "100644",
      type: "blob",
      sha: null
    });
  }
  if (!parentCommitSha) {
    const first = sanitizedFiles[0] ?? {
      path: "README.md",
      content: `# ${repo}

Initialized by ProjectForge AI.
`
    };
    const encoded = first.path.split("/").map(encodeURIComponent).join("/");
    await githubRequest(token, `/repos/${owner}/${repo}/contents/${encoded}`, {
      method: "PUT",
      body: JSON.stringify({
        message: "chore: initialize repository",
        content: Buffer.from(first.content, "utf8").toString("base64"),
        branch
      })
    });
    const refAfterInit = await githubRequest(
      token,
      `/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`
    );
    parentCommitSha = refAfterInit.object.sha;
    const parentCommit = await githubRequest(
      token,
      `/repos/${owner}/${repo}/git/commits/${parentCommitSha}`
    );
    baseTreeSha = parentCommit.tree.sha;
  }
  const createdTree = await githubRequest(
    token,
    `/repos/${owner}/${repo}/git/trees`,
    {
      method: "POST",
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: treeEntries
      })
    }
  );
  const createdCommit = await githubRequest(
    token,
    `/repos/${owner}/${repo}/git/commits`,
    {
      method: "POST",
      body: JSON.stringify({
        message: commitMessage,
        tree: createdTree.sha,
        parents: [parentCommitSha]
      })
    }
  );
  await githubRequest(
    token,
    `/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        sha: createdCommit.sha,
        force: false
      })
    }
  );
  return {
    commitSha: createdCommit.sha,
    shortSha: createdCommit.sha.slice(0, 7),
    treeSha: createdTree.sha,
    filesCount: treeEntries.length,
    syncedFileShas
  };
}

// server/services/migrationService.ts
var import_genai2 = require("@google/genai");

// server/services/sqlService.ts
function stripSqlCommentsAndLiterals(sql) {
  return sql.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/'(?:''|[^'])*'/g, "''");
}
function analyzeSqlSafety(sql) {
  const cleaned = stripSqlCommentsAndLiterals(sql);
  const destructiveStatements = [];
  const patterns = [
    { regex: /\bdrop\s+table\b/i, label: "DROP TABLE" },
    { regex: /\bdrop\s+schema\b/i, label: "DROP SCHEMA" },
    { regex: /\bdrop\s+database\b/i, label: "DROP DATABASE" },
    { regex: /\btruncate\b/i, label: "TRUNCATE" },
    { regex: /\bdelete\s+from\b/i, label: "DELETE FROM" },
    { regex: /\balter\s+table\b[\s\S]*?\bdrop\s+column\b/i, label: "ALTER TABLE DROP COLUMN" }
  ];
  for (const { regex, label } of patterns) {
    if (regex.test(cleaned)) {
      destructiveStatements.push(label);
    }
  }
  const firstToken = cleaned.trim().split(/\s+/)[0]?.toUpperCase() || "SQL";
  return {
    isDestructive: destructiveStatements.length > 0,
    destructiveStatements,
    statementType: firstToken
  };
}
function formatSqlQuery(rawSql) {
  const normalized = rawSql.replace(/\s+/g, " ").trim();
  if (!normalized) return "";
  const keywords = [
    "SELECT",
    "FROM",
    "WHERE",
    "INNER JOIN",
    "LEFT JOIN",
    "RIGHT JOIN",
    "JOIN",
    "ON",
    "GROUP BY",
    "HAVING",
    "ORDER BY",
    "LIMIT",
    "OFFSET",
    "INSERT INTO",
    "VALUES",
    "UPDATE",
    "SET",
    "DELETE FROM",
    "CREATE TABLE",
    "ALTER TABLE",
    "DROP TABLE",
    "RETURNING"
  ];
  let formatted = normalized;
  for (const kw of keywords) {
    const regex = new RegExp(`\\b${kw}\\b`, "gi");
    formatted = formatted.replace(regex, kw);
  }
  const lineBreakKeywords = [
    "FROM",
    "WHERE",
    "INNER JOIN",
    "LEFT JOIN",
    "RIGHT JOIN",
    "JOIN",
    "GROUP BY",
    "HAVING",
    "ORDER BY",
    "LIMIT",
    "VALUES",
    "SET",
    "RETURNING"
  ];
  for (const kw of lineBreakKeywords) {
    const regex = new RegExp(`\\s+(${kw})\\b`, "g");
    formatted = formatted.replace(regex, `
$1`);
  }
  return formatted;
}
async function executeLiveSql(rawSql, approvedDestructive = false) {
  const sql = rawSql.trim();
  if (!sql) {
    throw Object.assign(new Error("SQL query cannot be empty."), { status: 400 });
  }
  if (sql.length > 5e4) {
    throw Object.assign(new Error("SQL payload exceeds 50,000 character limit."), { status: 400 });
  }
  const safety = analyzeSqlSafety(sql);
  if (safety.isDestructive && !approvedDestructive) {
    throw Object.assign(
      new Error(
        `Approval required before executing destructive operations (${safety.destructiveStatements.join(", ")}).`
      ),
      {
        code: "DESTRUCTIVE_APPROVAL_REQUIRED",
        status: 409,
        destructiveStatements: safety.destructiveStatements
      }
    );
  }
  const pool = getSupabasePgPool();
  const startedAt = Date.now();
  const client = await pool.connect();
  try {
    const result = await client.query(sql);
    const lastResult = Array.isArray(result) ? result[result.length - 1] : result;
    const fields = lastResult?.fields ?? [];
    const columns = fields.map((f) => f.name);
    const rows = lastResult?.rows ?? [];
    return {
      columns,
      rows,
      rowCount: typeof lastResult?.rowCount === "number" ? lastResult.rowCount : rows.length,
      durationMs: Date.now() - startedAt,
      command: lastResult?.command || safety.statementType
    };
  } finally {
    client.release();
  }
}

// server/services/migrationService.ts
async function generateAiDatabaseSchema(params) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw Object.assign(
      new Error("Gemini API key (GEMINI_API_KEY) is not configured on the server."),
      { code: "MISSING_API_KEY", status: 503, envVar: "GEMINI_API_KEY" }
    );
  }
  const ai = new import_genai2.GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
  const existingSummary = params.existingTables.map((t) => `${t.schema}.${t.name}(${t.columns.map((c) => `${c.name}:${c.type}`).join(", ")})`).join("\n");
  const systemInstruction = [
    "You are the ProjectForge AI Database Architect specializing in PostgreSQL and Supabase schemas.",
    `Target database scope: "${params.scopeName}" (default schema: "${params.targetSchema}").`,
    "Design normalized PostgreSQL tables with explicit primary keys (uuid or bigint), foreign key references, unique constraints, sensible defaults, and Row Level Security enabled by default.",
    "Generate a clean, idempotent PostgreSQL SQL migration using CREATE SCHEMA IF NOT EXISTS, CREATE TABLE IF NOT EXISTS, foreign key REFERENCES, indexes, and ALTER TABLE ... ENABLE ROW LEVEL SECURITY.",
    "Keep identifiers snake_case and only use standard PostgreSQL types: uuid, text, varchar(255), integer, bigint, numeric, boolean, timestamptz, jsonb.",
    "If the user explicitly requests dropping/truncating/deleting tables or columns, include those statements in the SQL migration; otherwise prefer additive non-destructive migrations.",
    existingSummary ? `Existing tables in scope:
${existingSummary}` : "No existing tables yet."
  ].join("\n");
  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: params.prompt.trim(),
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: import_genai2.Type.OBJECT,
        properties: {
          migrationName: { type: import_genai2.Type.STRING, description: "Short snake_case migration identifier" },
          explanation: { type: import_genai2.Type.STRING, description: "Clear 2-4 sentence explanation of tables and relationships" },
          sqlMigration: { type: import_genai2.Type.STRING, description: "Complete PostgreSQL SQL migration script" },
          tables: {
            type: import_genai2.Type.ARRAY,
            items: {
              type: import_genai2.Type.OBJECT,
              properties: {
                name: { type: import_genai2.Type.STRING },
                schema: { type: import_genai2.Type.STRING },
                rlsEnabled: { type: import_genai2.Type.BOOLEAN },
                columns: {
                  type: import_genai2.Type.ARRAY,
                  items: {
                    type: import_genai2.Type.OBJECT,
                    properties: {
                      name: { type: import_genai2.Type.STRING },
                      type: { type: import_genai2.Type.STRING },
                      nullable: { type: import_genai2.Type.BOOLEAN },
                      isPrimary: { type: import_genai2.Type.BOOLEAN },
                      unique: { type: import_genai2.Type.BOOLEAN },
                      defaultValue: { type: import_genai2.Type.STRING },
                      referencesTable: { type: import_genai2.Type.STRING },
                      referencesColumn: { type: import_genai2.Type.STRING }
                    },
                    required: ["name", "type", "nullable"]
                  }
                }
              },
              required: ["name", "schema", "rlsEnabled", "columns"]
            }
          }
        },
        required: ["migrationName", "explanation", "sqlMigration", "tables"]
      }
    }
  });
  const parsed = JSON.parse((response.text ?? "{}").trim());
  const sqlMigration = parsed.sqlMigration?.trim() || "";
  const safety = analyzeSqlSafety(sqlMigration);
  return {
    migrationName: parsed.migrationName?.trim() || `ai_migration_${Date.now()}`,
    explanation: parsed.explanation?.trim() || "Generated database schema and SQL migration.",
    sqlMigration,
    tables: Array.isArray(parsed.tables) ? parsed.tables : [],
    isDestructive: safety.isDestructive,
    destructiveStatements: safety.destructiveStatements
  };
}
async function applyLiveMigration(params) {
  const safety = analyzeSqlSafety(params.sql);
  if (safety.isDestructive && !params.approvedDestructive) {
    throw Object.assign(
      new Error(
        `Explicit approval required before running destructive migration statements (${safety.destructiveStatements.join(", ")}).`
      ),
      {
        code: "DESTRUCTIVE_APPROVAL_REQUIRED",
        status: 409,
        destructiveStatements: safety.destructiveStatements
      }
    );
  }
  const pool = getSupabasePgPool();
  const client = await pool.connect();
  const startedAt = Date.now();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS public._projectforge_migrations (
        id serial PRIMARY KEY,
        name text NOT NULL,
        sql_checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await client.query(params.sql);
    await client.query(
      "INSERT INTO public._projectforge_migrations (name, sql_checksum) VALUES ($1, md5($2))",
      [params.name.slice(0, 120), params.sql]
    );
    await client.query("COMMIT");
    return {
      applied: true,
      durationMs: Date.now() - startedAt
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {
    });
    throw err;
  } finally {
    client.release();
  }
}

// server/services/storageService.ts
var MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
function validateBucketName(name) {
  const clean = name.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$/.test(clean)) {
    throw Object.assign(
      new Error("Bucket name must be 3-63 characters using lowercase letters, numbers, hyphens, or underscores."),
      { status: 400 }
    );
  }
  return clean;
}
function validateObjectPath(rawPath) {
  const clean = rawPath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean || clean.includes("..") || clean.includes("\0")) {
    throw Object.assign(new Error("Invalid storage file path."), { status: 400 });
  }
  return clean;
}
async function listStorageBuckets() {
  const client = getSupabaseAdminClient();
  const { data, error } = await client.storage.listBuckets();
  if (error) {
    throw Object.assign(new Error(error.message), { status: 502 });
  }
  return (data ?? []).map((b) => ({
    id: b.id,
    name: b.name,
    visibility: b.public ? "Public" : "Private",
    objectCount: 0,
    sizeLabel: "Live bucket",
    allowedMime: Array.isArray(b.allowed_mime_types) && b.allowed_mime_types.length > 0 ? b.allowed_mime_types.join(", ") : "All MIME types",
    maxFileSizeMb: typeof b.file_size_limit === "number" ? Math.round(b.file_size_limit / (1024 * 1024)) : void 0
  }));
}
async function createStorageBucket(params) {
  const bucketName = validateBucketName(params.name);
  const client = getSupabaseAdminClient();
  const { data, error } = await client.storage.createBucket(bucketName, {
    public: Boolean(params.isPublic),
    fileSizeLimit: MAX_UPLOAD_BYTES,
    allowedMimeTypes: params.allowedMimeTypes?.length ? params.allowedMimeTypes : void 0
  });
  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  return {
    id: data.name,
    name: data.name,
    visibility: params.isPublic ? "Public" : "Private",
    objectCount: 0,
    sizeLabel: "0 KB",
    allowedMime: params.allowedMimeTypes?.join(", ") || "All MIME types"
  };
}
async function listBucketObjects(bucket) {
  const safeBucket = validateBucketName(bucket);
  const client = getSupabaseAdminClient();
  const { data, error } = await client.storage.from(safeBucket).list("", {
    limit: 100,
    sortBy: { column: "updated_at", order: "desc" }
  });
  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  return (data ?? []).filter((item) => item.name !== ".emptyFolderPlaceholder").map((item) => {
    const pub = client.storage.from(safeBucket).getPublicUrl(item.name);
    return {
      id: item.id ?? item.name,
      name: item.name,
      sizeBytes: Number(item.metadata?.size ?? 0),
      mimeType: String(item.metadata?.mimetype ?? "application/octet-stream"),
      updatedAt: item.updated_at ? item.updated_at.replace("T", " ").slice(0, 19) : "",
      publicUrl: pub.data?.publicUrl ?? null
    };
  });
}
async function uploadBucketObject(params) {
  const safeBucket = validateBucketName(params.bucket);
  const safePath = validateObjectPath(params.fileName);
  const buffer = Buffer.from(params.contentBase64, "base64");
  if (buffer.length === 0) {
    throw Object.assign(new Error("Uploaded file cannot be empty."), { status: 400 });
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw Object.assign(new Error("File exceeds maximum 5 MB upload size."), { status: 400 });
  }
  const client = getSupabaseAdminClient();
  const { error } = await client.storage.from(safeBucket).upload(safePath, buffer, {
    contentType: params.mimeType || "application/octet-stream",
    upsert: true
  });
  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  return { uploaded: true, path: safePath, sizeBytes: buffer.length };
}
async function deleteBucketObject(bucket, fileName, approved) {
  if (!approved) {
    throw Object.assign(new Error("Confirmation required before deleting a storage object."), {
      code: "DESTRUCTIVE_APPROVAL_REQUIRED",
      status: 409
    });
  }
  const safeBucket = validateBucketName(bucket);
  const safePath = validateObjectPath(fileName);
  const client = getSupabaseAdminClient();
  const { error } = await client.storage.from(safeBucket).remove([safePath]);
  if (error) {
    throw Object.assign(new Error(error.message), { status: 400 });
  }
  return { deleted: true };
}

// server/services/creditService.ts
var import_node_crypto6 = __toESM(require("node:crypto"), 1);
async function getUserCreditBalance(userId) {
  const repo = getBillingRepository();
  const periodKey = getCurrentPeriodKey();
  const [activeSub, plans, existing] = await Promise.all([
    repo.getActiveSubscription(userId),
    repo.listPlans(),
    repo.getCreditBalance(userId)
  ]);
  const plan = plans.find((p) => p.id === (activeSub?.planId ?? "free")) ?? getDefaultPlans()[0];
  const now = (/* @__PURE__ */ new Date()).toISOString();
  if (!existing) {
    const initial = {
      userId,
      balance: plan.monthlyAiCredits,
      monthlyAllowance: plan.monthlyAiCredits,
      periodKey,
      updatedAt: now
    };
    const { created, record } = await repo.insertCreditBalanceIfMissing(initial);
    if (created) {
      await repo.insertCreditTransaction({
        id: import_node_crypto6.default.randomUUID(),
        userId,
        delta: plan.monthlyAiCredits,
        balanceAfter: plan.monthlyAiCredits,
        kind: "plan_grant",
        referenceId: activeSub?.id ?? null,
        description: `${plan.name} monthly AI credit allowance (${periodKey})`,
        createdAt: now
      });
    }
    return record;
  }
  if (existing.periodKey !== periodKey) {
    const rolloverNext = {
      userId,
      balance: plan.monthlyAiCredits,
      monthlyAllowance: plan.monthlyAiCredits,
      periodKey,
      updatedAt: now
    };
    const { updated, record } = await repo.rolloverCreditBalanceIfPeriodMatches(
      userId,
      existing.periodKey,
      rolloverNext
    );
    if (updated) {
      await repo.insertCreditTransaction({
        id: import_node_crypto6.default.randomUUID(),
        userId,
        delta: plan.monthlyAiCredits,
        balanceAfter: plan.monthlyAiCredits,
        kind: "plan_grant",
        referenceId: activeSub?.id ?? null,
        description: `Monthly credit renewal for ${plan.name} (${periodKey})`,
        createdAt: now
      });
    }
    return record;
  }
  return existing;
}
async function grantPlanCredits(userId, monthlyAllowance, referenceId, description) {
  const repo = getBillingRepository();
  const periodKey = getCurrentPeriodKey();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const safeAllowance = Math.max(0, Math.floor(monthlyAllowance));
  const existing = await repo.getCreditBalance(userId);
  const nextBalance = existing ? Math.max(existing.balance, safeAllowance) : safeAllowance;
  const saved = await repo.upsertCreditBalance({
    userId,
    balance: nextBalance,
    monthlyAllowance: safeAllowance,
    periodKey,
    updatedAt: now
  });
  await repo.insertCreditTransaction({
    id: import_node_crypto6.default.randomUUID(),
    userId,
    delta: safeAllowance,
    balanceAfter: saved.balance,
    kind: "plan_grant",
    referenceId,
    description,
    createdAt: now
  });
  return saved;
}
async function consumeCredits(params) {
  const repo = getBillingRepository();
  const current = await getUserCreditBalance(params.userId);
  const amount = Math.max(1, Math.ceil(params.amount));
  if (current.balance < amount) {
    throw Object.assign(
      new Error(
        `Insufficient AI credits (${current.balance} remaining, ${amount} required). Upgrade your plan on the Pricing page to continue.`
      ),
      { status: 402, code: "INSUFFICIENT_CREDITS" }
    );
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const { deducted, record } = await repo.conditionalDeductCredits(params.userId, amount, now);
  if (!deducted || !record) {
    const remaining = record?.balance ?? 0;
    throw Object.assign(
      new Error(
        `Insufficient AI credits (${remaining} remaining, ${amount} required). Upgrade your plan on the Pricing page to continue.`
      ),
      { status: 402, code: "INSUFFICIENT_CREDITS" }
    );
  }
  await repo.insertCreditTransaction({
    id: import_node_crypto6.default.randomUUID(),
    userId: params.userId,
    delta: -amount,
    balanceAfter: record.balance,
    kind: params.kind,
    referenceId: params.referenceId,
    description: params.description,
    createdAt: now
  });
  return record;
}
async function adminAdjustCredits(params) {
  const repo = getBillingRepository();
  const current = await getUserCreditBalance(params.userId);
  const delta = Math.trunc(params.delta);
  if (!Number.isFinite(delta) || delta === 0) {
    throw Object.assign(new Error("Credit adjustment delta must be a non-zero integer."), {
      status: 400
    });
  }
  const nextBalance = Math.max(0, current.balance + delta);
  const actualDelta = nextBalance - current.balance;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const updated = await repo.upsertCreditBalance({
    userId: current.userId,
    balance: nextBalance,
    monthlyAllowance: current.monthlyAllowance,
    periodKey: current.periodKey,
    updatedAt: now
  });
  await repo.insertCreditTransaction({
    id: import_node_crypto6.default.randomUUID(),
    userId: params.userId,
    delta: actualDelta,
    balanceAfter: updated.balance,
    kind: "admin_adjustment",
    referenceId: params.adminEmail,
    description: params.reason.trim() || `Administrator credit adjustment by ${params.adminEmail}`,
    createdAt: now
  });
  return updated;
}
async function getCreditHistory(userId) {
  return getBillingRepository().listCreditTransactions(userId, 50);
}

// server/services/paymentService.ts
var import_node_crypto9 = __toESM(require("node:crypto"), 1);

// server/services/invoiceService.ts
var import_node_crypto7 = __toESM(require("node:crypto"), 1);
async function issueInvoiceForPayment(params) {
  const repo = getBillingRepository();
  const existing = await repo.getInvoiceByPaymentId(params.payment.id);
  if (existing) return existing;
  const periodKey = getCurrentPeriodKey().replace("-", "");
  const count = await repo.countInvoices();
  const seq = String(count + 1).padStart(4, "0");
  const invoiceNumber = `INV-${periodKey}-${seq}`;
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const buildInvoice = (num) => ({
    id: import_node_crypto7.default.randomUUID(),
    invoiceNumber: num,
    userId: params.payment.userId,
    userEmail: params.payment.userEmail,
    paymentId: params.payment.id,
    planId: params.plan.id,
    planName: params.plan.name,
    billingCycle: params.payment.billingCycle,
    amountCents: params.payment.amountCents,
    currency: params.payment.currency,
    status: "paid",
    periodStart: params.subscription.currentPeriodStart,
    periodEnd: params.subscription.currentPeriodEnd,
    issuedAt: nowIso
  });
  try {
    return await repo.insertInvoice(buildInvoice(invoiceNumber));
  } catch (err) {
    const existingAfterRace = await repo.getInvoiceByPaymentId(params.payment.id);
    if (existingAfterRace) return existingAfterRace;
    const code = err?.code;
    if (code === "23505") {
      const suffix = import_node_crypto7.default.randomBytes(2).toString("hex").toUpperCase();
      return repo.insertInvoice(buildInvoice(`${invoiceNumber}-${suffix}`));
    }
    throw err;
  }
}
async function getUserInvoices(userId) {
  return getBillingRepository().listInvoices(userId, 100);
}
async function getInvoiceWithAccessCheck(invoiceId, userId, isAdmin) {
  const inv = await getBillingRepository().getInvoiceById(invoiceId);
  if (!inv) return { status: "not_found" };
  if (!isAdmin && inv.userId !== userId) return { status: "forbidden" };
  return { status: "ok", invoice: inv };
}
async function markInvoiceRefunded(paymentId) {
  await getBillingRepository().markInvoicesRefundedByPaymentId(paymentId);
}

// server/services/subscriptionService.ts
var import_node_crypto8 = __toESM(require("node:crypto"), 1);
async function getAllPlans() {
  return getBillingRepository().listPlans();
}
async function getPlanById(planId) {
  const found = await getBillingRepository().getPlanById(planId);
  if (!found || !found.isActive) {
    throw Object.assign(new Error(`Subscription plan "${planId}" not found or inactive.`), {
      status: 404,
      code: "PLAN_NOT_FOUND"
    });
  }
  return found;
}
async function getActiveSubscription(userId, userEmail = "") {
  const repo = getBillingRepository();
  const active = await repo.getActiveSubscription(userId);
  if (active) return active;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const plans = await repo.listPlans();
  const freePlan = plans.find((p) => p.id === "free") ?? getDefaultPlans()[0];
  const freeSub = await repo.insertSubscription({
    id: import_node_crypto8.default.randomUUID(),
    userId,
    userEmail: userEmail || "developer@projectforge.dev",
    planId: "free",
    billingCycle: "monthly",
    status: "active",
    provider: "internal",
    providerSubscriptionId: null,
    currentPeriodStart: now,
    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString(),
    cancelAtPeriodEnd: false,
    canceledAt: null,
    createdAt: now,
    updatedAt: now
  });
  await grantPlanCredits(userId, freePlan.monthlyAiCredits, freeSub.id, "Free plan activation");
  return freeSub;
}
async function getSubscriptionHistory(userId) {
  return getBillingRepository().listSubscriptions(userId);
}
async function activatePaidOrVerifiedSubscription(params) {
  const repo = getBillingRepository();
  const plan = await getPlanById(params.planId);
  const now = /* @__PURE__ */ new Date();
  const nowIso = now.toISOString();
  const durationDays = params.billingCycle === "yearly" ? 365 : 30;
  const periodEndIso = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1e3).toISOString();
  await repo.cancelActiveSubscriptions(params.userId, nowIso);
  const nextSub = await repo.insertSubscription({
    id: import_node_crypto8.default.randomUUID(),
    userId: params.userId,
    userEmail: params.userEmail,
    planId: plan.id,
    billingCycle: params.billingCycle,
    status: "active",
    provider: params.provider,
    providerSubscriptionId: params.providerSubscriptionId ?? null,
    currentPeriodStart: nowIso,
    currentPeriodEnd: periodEndIso,
    cancelAtPeriodEnd: false,
    canceledAt: null,
    createdAt: nowIso,
    updatedAt: nowIso
  });
  await grantPlanCredits(
    params.userId,
    plan.monthlyAiCredits,
    nextSub.id,
    `${plan.name} (${params.billingCycle}) subscription activated`
  );
  return nextSub;
}
async function downgradeToFreePlan(userId, userEmail) {
  return activatePaidOrVerifiedSubscription({
    userId,
    userEmail,
    planId: "free",
    billingCycle: "monthly",
    provider: "internal"
  });
}
async function cancelUserSubscription(params) {
  const repo = getBillingRepository();
  const active = await getActiveSubscription(params.userId, params.userEmail);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (active.planId === "free") {
    throw Object.assign(new Error("The Free plan does not have an active paid subscription to cancel."), {
      status: 400
    });
  }
  if (params.immediate) {
    await repo.updateSubscription(active.id, {
      status: "canceled",
      canceledAt: nowIso,
      updatedAt: nowIso
    });
    return downgradeToFreePlan(params.userId, params.userEmail);
  }
  return repo.updateSubscription(active.id, {
    cancelAtPeriodEnd: true,
    canceledAt: nowIso,
    updatedAt: nowIso
  });
}
async function renewUserSubscription(userId, userEmail) {
  const repo = getBillingRepository();
  const active = await getActiveSubscription(userId, userEmail);
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  if (active.cancelAtPeriodEnd) {
    return repo.updateSubscription(active.id, {
      cancelAtPeriodEnd: false,
      canceledAt: null,
      updatedAt: nowIso
    });
  }
  if (active.planId !== "free") {
    throw Object.assign(
      new Error("Paid plan renewal requires a verified payment through Stripe or Razorpay."),
      { status: 402, code: "PAYMENT_REQUIRED_FOR_RENEWAL" }
    );
  }
  const durationDays = 30;
  const updated = await repo.updateSubscription(active.id, {
    currentPeriodStart: nowIso,
    currentPeriodEnd: new Date(Date.now() + durationDays * 24 * 60 * 60 * 1e3).toISOString(),
    updatedAt: nowIso
  });
  const plan = await getPlanById("free");
  await grantPlanCredits(userId, plan.monthlyAiCredits, updated.id, "Free plan monthly renewal");
  return updated;
}

// server/services/paymentService.ts
function getPaymentProvidersStatus() {
  const stripeSecret = process.env["STRIPE_SECRET_KEY"]?.trim() || "";
  const stripePub = process.env["STRIPE_PUBLISHABLE_KEY"]?.trim() || "";
  const stripeWebhook = process.env["STRIPE_WEBHOOK_SECRET"]?.trim() || "";
  const razorKeyId = process.env["RAZORPAY_KEY_ID"]?.trim() || "";
  const razorSecret = process.env["RAZORPAY_KEY_SECRET"]?.trim() || "";
  const razorWebhook = process.env["RAZORPAY_WEBHOOK_SECRET"]?.trim() || "";
  const stripeMissing = [
    ...!stripeSecret ? ["STRIPE_SECRET_KEY"] : [],
    ...!stripePub ? ["STRIPE_PUBLISHABLE_KEY"] : []
  ];
  const razorMissing = [
    ...!razorKeyId ? ["RAZORPAY_KEY_ID"] : [],
    ...!razorSecret ? ["RAZORPAY_KEY_SECRET"] : []
  ];
  return [
    {
      id: "stripe",
      name: "Stripe",
      configured: Boolean(stripeSecret && stripePub),
      webhookConfigured: Boolean(stripeWebhook),
      publicKey: stripePub || null,
      missingEnvVars: stripeMissing,
      setupInstructions: [
        "Copy your Secret key and Publishable key from the Stripe Dashboard (Developers > API keys).",
        "Add STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, and STRIPE_WEBHOOK_SECRET in Settings > Secrets.",
        `Configure your Stripe webhook endpoint URL to ${getAppUrl()}/api/billing/webhooks/stripe.`
      ]
    },
    {
      id: "razorpay",
      name: "Razorpay",
      configured: Boolean(razorKeyId && razorSecret),
      webhookConfigured: Boolean(razorWebhook),
      publicKey: razorKeyId || null,
      missingEnvVars: razorMissing,
      setupInstructions: [
        "Generate Key ID and Key Secret in the Razorpay Dashboard (Account & Settings > API Keys).",
        "Add RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in Settings > Secrets.",
        `Configure your Razorpay webhook URL to ${getAppUrl()}/api/billing/webhooks/razorpay.`
      ]
    }
  ];
}
function assertProviderConfigured(provider) {
  const status = getPaymentProvidersStatus().find((p) => p.id === provider);
  if (!status || !status.configured) {
    throw Object.assign(
      new Error(
        `Payment Provider Not Configured: ${provider === "stripe" ? "Stripe" : "Razorpay"} requires server secrets (${status?.missingEnvVars.join(", ") || provider}) in Settings > Secrets.`
      ),
      {
        status: 503,
        code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
        provider,
        missingEnvVars: status?.missingEnvVars ?? []
      }
    );
  }
}
var stripeAdapter = {
  id: "stripe",
  async createCheckout(params) {
    assertProviderConfigured("stripe");
    const secretKey = process.env["STRIPE_SECRET_KEY"].trim();
    const appUrl = getAppUrl();
    const body = new URLSearchParams({
      mode: "payment",
      customer_email: params.userEmail,
      success_url: `${appUrl}/#/billing?stripe_session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/#/pricing?checkout=canceled`,
      "line_items[0][price_data][currency]": params.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(params.amountCents),
      "line_items[0][price_data][product_data][name]": `ProjectForge AI ${params.planName} (${params.billingCycle})`,
      "line_items[0][quantity]": "1",
      "metadata[userId]": params.userId,
      "metadata[userEmail]": params.userEmail,
      "metadata[planId]": params.planId,
      "metadata[billingCycle]": params.billingCycle,
      "metadata[paymentRecordId]": params.paymentRecordId
    });
    const resp = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: body.toString()
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.id || !data.url) {
      throw Object.assign(
        new Error(data.error?.message || `Stripe Checkout session creation failed (${resp.status})`),
        { status: 502, code: "STRIPE_CHECKOUT_ERROR" }
      );
    }
    return {
      provider: "stripe",
      paymentId: params.paymentRecordId,
      amountCents: params.amountCents,
      currency: params.currency,
      sessionId: data.id,
      checkoutUrl: data.url
    };
  },
  async verifyReturnPayment({ payment, payload }) {
    assertProviderConfigured("stripe");
    const sessionId = payload["sessionId"] || payment.providerOrderOrSessionId;
    const secretKey = process.env["STRIPE_SECRET_KEY"].trim();
    const resp = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
      {
        headers: { Authorization: `Bearer ${secretKey}` }
      }
    );
    const session = await resp.json().catch(() => ({}));
    if (!resp.ok || !session.id) {
      return {
        verified: false,
        providerPaymentId: "",
        reason: session.error?.message || "Unable to retrieve Stripe Checkout session."
      };
    }
    if (session.payment_status !== "paid") {
      return {
        verified: false,
        providerPaymentId: session.payment_intent || "",
        reason: `Stripe Checkout status is "${session.payment_status || "unpaid"}", not paid.`
      };
    }
    if (typeof session.amount_total === "number" && session.amount_total !== payment.amountCents) {
      return {
        verified: false,
        providerPaymentId: session.payment_intent || "",
        reason: "Stripe payment amount mismatch against server plan price."
      };
    }
    return {
      verified: true,
      providerPaymentId: typeof session.payment_intent === "string" && session.payment_intent ? session.payment_intent : session.id
    };
  },
  async refundPayment({ payment, reason }) {
    assertProviderConfigured("stripe");
    if (!payment.providerPaymentId) {
      throw Object.assign(new Error("No verified Stripe payment intent ID recorded for refund."), {
        status: 400
      });
    }
    const secretKey = process.env["STRIPE_SECRET_KEY"].trim();
    const params = new URLSearchParams({
      payment_intent: payment.providerPaymentId,
      ...reason ? { reason: "requested_by_customer" } : {}
    });
    const resp = await fetch("https://api.stripe.com/v1/refunds", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params.toString()
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.id) {
      throw Object.assign(new Error(data.error?.message || "Stripe refund request failed."), {
        status: 502
      });
    }
    return { refundId: data.id };
  }
};
var razorpayAdapter = {
  id: "razorpay",
  async createCheckout(params) {
    assertProviderConfigured("razorpay");
    const keyId = process.env["RAZORPAY_KEY_ID"].trim();
    const keySecret = process.env["RAZORPAY_KEY_SECRET"].trim();
    const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const resp = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        amount: params.amountCents,
        currency: params.currency.toUpperCase(),
        receipt: params.paymentRecordId.slice(0, 40),
        notes: {
          userId: params.userId,
          planId: params.planId,
          billingCycle: params.billingCycle,
          paymentRecordId: params.paymentRecordId
        }
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.id) {
      throw Object.assign(
        new Error(data.error?.description || `Razorpay order creation failed (${resp.status})`),
        { status: 502, code: "RAZORPAY_ORDER_ERROR" }
      );
    }
    return {
      provider: "razorpay",
      paymentId: params.paymentRecordId,
      amountCents: params.amountCents,
      currency: params.currency,
      orderId: data.id,
      razorpayKeyId: keyId
    };
  },
  async verifyReturnPayment({ payment, payload }) {
    assertProviderConfigured("razorpay");
    const keyId = process.env["RAZORPAY_KEY_ID"].trim();
    const keySecret = process.env["RAZORPAY_KEY_SECRET"].trim();
    const orderId = payload["razorpay_order_id"] || payment.providerOrderOrSessionId;
    const paymentId = payload["razorpay_payment_id"] || "";
    const signature = payload["razorpay_signature"] || "";
    if (!orderId || !paymentId || !signature) {
      return {
        verified: false,
        providerPaymentId: paymentId,
        reason: "Missing razorpay_order_id, razorpay_payment_id, or razorpay_signature."
      };
    }
    const expected = import_node_crypto9.default.createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
    const sigBuf = Buffer.from(signature, "utf8");
    const expBuf = Buffer.from(expected, "utf8");
    if (sigBuf.length !== expBuf.length || !import_node_crypto9.default.timingSafeEqual(sigBuf, expBuf)) {
      return {
        verified: false,
        providerPaymentId: paymentId,
        reason: "Invalid Razorpay payment signature."
      };
    }
    const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const resp = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: authHeader }
    });
    const rzpPayment = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        verified: false,
        providerPaymentId: paymentId,
        reason: rzpPayment.error?.description || "Failed to verify Razorpay payment status."
      };
    }
    if (rzpPayment.status !== "captured" && rzpPayment.status !== "authorized") {
      return {
        verified: false,
        providerPaymentId: paymentId,
        reason: `Razorpay payment status is "${rzpPayment.status}", not captured.`
      };
    }
    if (typeof rzpPayment.amount === "number" && rzpPayment.amount !== payment.amountCents) {
      return {
        verified: false,
        providerPaymentId: paymentId,
        reason: "Razorpay payment amount mismatch."
      };
    }
    return { verified: true, providerPaymentId: paymentId };
  },
  async refundPayment({ payment, reason }) {
    assertProviderConfigured("razorpay");
    if (!payment.providerPaymentId) {
      throw Object.assign(new Error("No verified Razorpay payment ID recorded for refund."), {
        status: 400
      });
    }
    const keyId = process.env["RAZORPAY_KEY_ID"].trim();
    const keySecret = process.env["RAZORPAY_KEY_SECRET"].trim();
    const authHeader = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const resp = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(payment.providerPaymentId)}/refund`,
      {
        method: "POST",
        headers: {
          Authorization: authHeader,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          amount: payment.amountCents,
          notes: { reason: reason || "Admin refund" }
        })
      }
    );
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.id) {
      throw Object.assign(new Error(data.error?.description || "Razorpay refund failed."), {
        status: 502
      });
    }
    return { refundId: data.id };
  }
};
var ADAPTERS = {
  stripe: stripeAdapter,
  razorpay: razorpayAdapter
};
async function initiateCheckout(params) {
  const plan = await getPlanById(params.planId);
  if (plan.id === "free") {
    throw Object.assign(new Error("Free plan does not require checkout. Use switch-to-free instead."), {
      status: 400
    });
  }
  const amountCents = params.billingCycle === "yearly" ? plan.yearlyPriceCents : plan.monthlyPriceCents;
  if (amountCents <= 0) {
    throw Object.assign(new Error("Selected plan requires custom enterprise billing agreement."), {
      status: 400
    });
  }
  assertProviderConfigured(params.provider);
  const paymentRecordId = import_node_crypto9.default.randomUUID();
  const adapter = ADAPTERS[params.provider];
  const result = await adapter.createCheckout({
    userId: params.userId,
    userEmail: params.userEmail,
    planId: plan.id,
    planName: plan.name,
    billingCycle: params.billingCycle,
    amountCents,
    currency: plan.currency,
    paymentRecordId
  });
  await getBillingRepository().insertPayment({
    id: paymentRecordId,
    userId: params.userId,
    userEmail: params.userEmail,
    subscriptionId: null,
    planId: plan.id,
    billingCycle: params.billingCycle,
    provider: params.provider,
    providerOrderOrSessionId: result.sessionId || result.orderId || paymentRecordId,
    providerPaymentId: null,
    amountCents,
    currency: plan.currency,
    status: "created",
    failureReason: null,
    refundedAmountCents: 0,
    refundedAt: null,
    verifiedAt: null,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  return result;
}
async function fulfillVerifiedPayment(params) {
  const repo = getBillingRepository();
  const plan = await getPlanById(params.payment.planId);
  if (params.payment.status === "succeeded" && params.payment.subscriptionId) {
    const existingSub = await repo.getSubscriptionById(params.payment.subscriptionId);
    if (existingSub) {
      const existingInv = await issueInvoiceForPayment({
        payment: params.payment,
        subscription: existingSub,
        plan
      });
      return { payment: params.payment, subscription: existingSub, invoice: existingInv };
    }
  }
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const sub = await activatePaidOrVerifiedSubscription({
    userId: params.payment.userId,
    userEmail: params.payment.userEmail,
    planId: params.payment.planId,
    billingCycle: params.payment.billingCycle,
    provider: params.payment.provider,
    providerSubscriptionId: params.providerPaymentId
  });
  const updatedPayment = await repo.updatePayment(params.payment.id, {
    status: "succeeded",
    providerPaymentId: params.providerPaymentId,
    verifiedAt: nowIso,
    failureReason: null,
    subscriptionId: sub.id
  });
  const invoice = await issueInvoiceForPayment({
    payment: updatedPayment,
    subscription: sub,
    plan
  });
  if (params.eventId) {
    await repo.insertBillingEventIdempotent({
      id: import_node_crypto9.default.randomUUID(),
      provider: updatedPayment.provider,
      eventId: params.eventId,
      eventType: "payment.verified",
      userId: updatedPayment.userId,
      payload: {
        paymentId: updatedPayment.id,
        invoiceNumber: invoice.invoiceNumber,
        planId: plan.id
      },
      processedAt: nowIso
    });
  }
  return { payment: updatedPayment, subscription: sub, invoice };
}
async function verifyClientPaymentReturn(params) {
  const repo = getBillingRepository();
  const payment = await repo.findPaymentByOrderOrSession(params.provider, params.orderOrSessionId);
  if (!payment) {
    throw Object.assign(new Error("Payment session or order not found on server."), {
      status: 404,
      code: "PAYMENT_NOT_FOUND"
    });
  }
  if (payment.userId !== params.userId) {
    throw Object.assign(new Error("Forbidden: payment does not belong to signed-in user."), {
      status: 403
    });
  }
  if (payment.status === "succeeded") {
    const fulfilled2 = await fulfillVerifiedPayment({
      payment,
      providerPaymentId: payment.providerPaymentId || payment.providerOrderOrSessionId
    });
    return { verified: true, ...fulfilled2 };
  }
  const adapter = ADAPTERS[params.provider];
  const check = await adapter.verifyReturnPayment({ payment, payload: params.payload });
  if (!check.verified) {
    const failedPayment = await repo.updatePayment(payment.id, {
      status: "failed",
      failureReason: check.reason || "Payment verification failed."
    });
    return { verified: false, payment: failedPayment, reason: failedPayment.failureReason || void 0 };
  }
  const fulfilled = await fulfillVerifiedPayment({
    payment,
    providerPaymentId: check.providerPaymentId
  });
  return { verified: true, ...fulfilled };
}
function verifyStripeWebhookSignature(rawBody, sigHeader, secret) {
  const parts = Object.fromEntries(
    sigHeader.split(",").map((kv) => {
      const idx = kv.indexOf("=");
      return idx > -1 ? [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()] : ["", ""];
    })
  );
  const timestamp = parts["t"];
  const v1 = parts["v1"];
  if (!timestamp || !v1) return false;
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1e3 - tsNum) > 300) {
    return false;
  }
  const expected = import_node_crypto9.default.createHmac("sha256", secret).update(`${timestamp}.${rawBody.toString("utf8")}`).digest("hex");
  const sigBuf = Buffer.from(v1, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  return sigBuf.length === expBuf.length && import_node_crypto9.default.timingSafeEqual(sigBuf, expBuf);
}
async function handleStripeWebhook(rawBody, sigHeader) {
  const webhookSecret = process.env["STRIPE_WEBHOOK_SECRET"]?.trim();
  if (!webhookSecret) {
    throw Object.assign(new Error("STRIPE_WEBHOOK_SECRET is not configured on server."), {
      status: 503,
      code: "PAYMENT_PROVIDER_NOT_CONFIGURED"
    });
  }
  if (!sigHeader || !verifyStripeWebhookSignature(rawBody, sigHeader, webhookSecret)) {
    throw Object.assign(new Error("Invalid Stripe webhook signature."), {
      status: 400,
      code: "INVALID_WEBHOOK_SIGNATURE"
    });
  }
  const event = JSON.parse(rawBody.toString("utf8"));
  const repo = getBillingRepository();
  const existingEvent = await repo.getBillingEventByEventId(event.id);
  if (existingEvent) {
    return { ok: true, idempotent: true, eventId: event.id };
  }
  const obj = event.data?.object ?? {};
  const sessionId = typeof obj["id"] === "string" ? obj["id"] : "";
  const paymentIntent = typeof obj["payment_intent"] === "string" ? obj["payment_intent"] : sessionId;
  let affectedUserId = null;
  if (event.type === "checkout.session.completed") {
    const payment = await repo.findPaymentByOrderOrSession("stripe", sessionId);
    if (payment) {
      affectedUserId = payment.userId;
      await fulfillVerifiedPayment({
        payment,
        providerPaymentId: paymentIntent,
        eventId: event.id
      });
    }
  } else if (event.type === "checkout.session.expired" || event.type === "payment_intent.payment_failed") {
    const payment = (sessionId ? await repo.findPaymentByOrderOrSession("stripe", sessionId) : null) ?? (paymentIntent ? await repo.findPaymentByProviderPaymentId("stripe", paymentIntent) : null);
    if (payment && payment.status !== "succeeded") {
      affectedUserId = payment.userId;
      await repo.updatePayment(payment.id, {
        status: "failed",
        failureReason: `Stripe event: ${event.type}`
      });
    }
  } else if (event.type === "charge.refunded") {
    const payment = await repo.findPaymentByProviderPaymentId("stripe", paymentIntent);
    if (payment) {
      affectedUserId = payment.userId;
      await repo.updatePayment(payment.id, {
        status: "refunded",
        refundedAmountCents: payment.amountCents,
        refundedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      await markInvoiceRefunded(payment.id);
      await downgradeToFreePlan(payment.userId, payment.userEmail);
    }
  }
  await repo.insertBillingEventIdempotent({
    id: import_node_crypto9.default.randomUUID(),
    provider: "stripe",
    eventId: event.id,
    eventType: event.type,
    userId: affectedUserId,
    payload: { objectId: sessionId },
    processedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  return { ok: true, idempotent: false, eventId: event.id, type: event.type };
}
async function handleRazorpayWebhook(rawBody, sigHeader) {
  const webhookSecret = process.env["RAZORPAY_WEBHOOK_SECRET"]?.trim();
  if (!webhookSecret) {
    throw Object.assign(new Error("RAZORPAY_WEBHOOK_SECRET is not configured on server."), {
      status: 503,
      code: "PAYMENT_PROVIDER_NOT_CONFIGURED"
    });
  }
  const expected = import_node_crypto9.default.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
  const sigBuf = Buffer.from(sigHeader || "", "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (!sigHeader || sigBuf.length !== expBuf.length || !import_node_crypto9.default.timingSafeEqual(sigBuf, expBuf)) {
    throw Object.assign(new Error("Invalid Razorpay webhook signature."), {
      status: 400,
      code: "INVALID_WEBHOOK_SIGNATURE"
    });
  }
  const payload = JSON.parse(rawBody.toString("utf8"));
  const paymentEntity = payload.payload?.payment?.entity;
  const orderId = paymentEntity?.order_id || payload.payload?.order?.entity?.id || "";
  const paymentId = paymentEntity?.id || "";
  const eventId = `rzp_${payload.event}_${paymentId || orderId}`;
  const repo = getBillingRepository();
  const existingEvent = await repo.getBillingEventByEventId(eventId);
  if (existingEvent) {
    return { ok: true, idempotent: true, eventId };
  }
  const payment = orderId ? await repo.findPaymentByOrderOrSession("razorpay", orderId) : null;
  if ((payload.event === "payment.captured" || payload.event === "order.paid") && payment && paymentId) {
    await fulfillVerifiedPayment({ payment, providerPaymentId: paymentId, eventId });
  } else if (payload.event === "payment.failed" && payment && payment.status !== "succeeded") {
    await repo.updatePayment(payment.id, {
      status: "failed",
      failureReason: paymentEntity?.error_description || "Razorpay payment failed."
    });
  } else if (payload.event === "refund.processed" && payment) {
    await repo.updatePayment(payment.id, {
      status: "refunded",
      refundedAmountCents: payment.amountCents,
      refundedAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    await markInvoiceRefunded(payment.id);
    await downgradeToFreePlan(payment.userId, payment.userEmail);
  }
  await repo.insertBillingEventIdempotent({
    id: import_node_crypto9.default.randomUUID(),
    provider: "razorpay",
    eventId,
    eventType: payload.event,
    userId: payment?.userId ?? null,
    payload: { orderId, paymentId },
    processedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  return { ok: true, idempotent: false, eventId, type: payload.event };
}
async function issueRefundForPayment(paymentId, reason) {
  const repo = getBillingRepository();
  const payment = await repo.getPaymentById(paymentId);
  if (!payment) {
    throw Object.assign(new Error("Payment record not found."), { status: 404 });
  }
  if (payment.status !== "succeeded") {
    throw Object.assign(new Error("Only succeeded verified payments can be refunded."), {
      status: 400
    });
  }
  const adapter = ADAPTERS[payment.provider];
  await adapter.refundPayment({ payment, reason });
  const refunded = await repo.updatePayment(payment.id, {
    status: "refunded",
    refundedAmountCents: payment.amountCents,
    refundedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  await markInvoiceRefunded(refunded.id);
  await downgradeToFreePlan(refunded.userId, refunded.userEmail);
  return refunded;
}
async function getUserPayments(userId) {
  return getBillingRepository().listPayments(userId, 100);
}

// server/services/adminService.ts
async function getAdminAnalyticsOverview() {
  const repo = getBillingRepository();
  const periodKey = getCurrentPeriodKey();
  const [adminRoles, allSubs, plans, periodUsage, payments, invoices] = await Promise.all([
    repo.listAdminRoles(),
    repo.listSubscriptions(),
    repo.listPlans(),
    repo.listUsageRecords(void 0, periodKey),
    repo.listPayments(void 0, 100),
    repo.listInvoices(void 0, 100)
  ]);
  const totalUsers = adminRoles.length;
  const activeSubs = allSubs.filter((s) => s.status === "active");
  const distribution = {
    FREE: 0,
    STARTER: 0,
    PRO: 0,
    ENTERPRISE: 0
  };
  let monthlyRecurringRevenueCents = 0;
  for (const sub of activeSubs) {
    const plan = plans.find((p) => p.id === sub.planId);
    if (!plan) continue;
    distribution[plan.tier] = (distribution[plan.tier] ?? 0) + 1;
    if (plan.id !== "free" && sub.provider !== "internal") {
      const monthlyContrib = sub.billingCycle === "yearly" ? Math.round(plan.yearlyPriceCents / 12) : plan.monthlyPriceCents;
      monthlyRecurringRevenueCents += monthlyContrib;
    }
  }
  const totalAiTokens = periodUsage.reduce((acc, u) => acc + u.aiTokens, 0);
  const totalAiGenerations = periodUsage.reduce((acc, u) => acc + u.aiGenerations, 0);
  const totalCloudMinutes = Number(
    periodUsage.reduce((acc, u) => acc + u.cloudExecutionMinutes, 0).toFixed(2)
  );
  const totalStorageMb = Number(
    periodUsage.reduce((acc, u) => acc + u.storageMb, 0).toFixed(2)
  );
  const succeededPayments = payments.filter((p) => p.status === "succeeded");
  const totalCollectedCents = succeededPayments.reduce((acc, p) => acc + p.amountCents, 0);
  return {
    periodKey,
    totalUsers,
    activeSubscriptions: activeSubs.length,
    activePaidSubscriptions: activeSubs.filter((s) => s.planId !== "free").length,
    monthlyRecurringRevenueCents,
    totalCollectedCents,
    subscriptionDistribution: distribution,
    consumption: {
      totalAiTokens,
      totalAiGenerations,
      totalCloudMinutes,
      totalStorageMb
    },
    payments,
    invoices,
    plans,
    paymentProviders: getPaymentProvidersStatus(),
    securityEvents: getSecurityEvents()
  };
}
async function listUsersForAdmin() {
  const repo = getBillingRepository();
  const periodKey = getCurrentPeriodKey();
  const [adminRoles, allSubs, plans, periodUsage] = await Promise.all([
    repo.listAdminRoles(),
    repo.listSubscriptions(),
    repo.listPlans(),
    repo.listUsageRecords(void 0, periodKey)
  ]);
  return Promise.all(
    adminRoles.map(async (u) => {
      const sub = allSubs.find((s) => s.userId === u.userId && s.status === "active");
      const plan = plans.find((p) => p.id === (sub?.planId ?? "free"));
      const credits = await getUserCreditBalance(u.userId);
      const usage = periodUsage.find((rec) => rec.userId === u.userId);
      return {
        userId: u.userId,
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        planId: sub?.planId ?? "free",
        planTier: plan?.tier ?? "FREE",
        subscriptionStatus: sub?.status ?? "active",
        creditBalance: credits.balance,
        monthlyAllowance: credits.monthlyAllowance,
        aiTokens: usage?.aiTokens ?? 0,
        aiGenerations: usage?.aiGenerations ?? 0,
        cloudMinutes: usage?.cloudExecutionMinutes ?? 0,
        storageMb: usage?.storageMb ?? 0,
        createdAt: u.createdAt
      };
    })
  );
}
async function updateUserAdminRole(params) {
  const repo = getBillingRepository();
  const target = await repo.getAdminRole(params.targetUserId);
  if (!target) {
    throw Object.assign(new Error("Target user not found."), { status: 404 });
  }
  if (target.userId === params.actorUserId && params.nextRole === "user") {
    throw Object.assign(new Error("Administrators cannot revoke their own admin role."), {
      status: 400
    });
  }
  return repo.upsertAdminRole({
    ...target,
    role: params.nextRole,
    grantedBy: params.actorEmail,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
}
async function updatePlanLimitsByAdmin(planId, patch) {
  const repo = getBillingRepository();
  const existing = await repo.getPlanById(planId);
  if (!existing) {
    throw Object.assign(new Error(`Plan "${planId}" not found.`), { status: 404 });
  }
  const plan = { ...existing };
  if (typeof patch.name === "string" && patch.name.trim()) plan.name = patch.name.trim();
  if (typeof patch.tagline === "string") plan.tagline = patch.tagline.trim();
  if (typeof patch.monthlyPriceCents === "number" && patch.monthlyPriceCents >= 0) {
    plan.monthlyPriceCents = Math.round(patch.monthlyPriceCents);
  }
  if (typeof patch.yearlyPriceCents === "number" && patch.yearlyPriceCents >= 0) {
    plan.yearlyPriceCents = Math.round(patch.yearlyPriceCents);
  }
  if (typeof patch.monthlyAiCredits === "number" && patch.monthlyAiCredits >= 0) {
    plan.monthlyAiCredits = Math.round(patch.monthlyAiCredits);
  }
  if (typeof patch.maxProjects === "number" && patch.maxProjects >= 1) {
    plan.maxProjects = Math.round(patch.maxProjects);
  }
  if (typeof patch.cloudExecutionMinutes === "number" && patch.cloudExecutionMinutes >= 0) {
    plan.cloudExecutionMinutes = Math.round(patch.cloudExecutionMinutes);
  }
  if (typeof patch.storageLimitMb === "number" && patch.storageLimitMb >= 0) {
    plan.storageLimitMb = Math.round(patch.storageLimitMb);
  }
  if (typeof patch.maxDeploymentsPerMonth === "number" && patch.maxDeploymentsPerMonth >= 0) {
    plan.maxDeploymentsPerMonth = Math.round(patch.maxDeploymentsPerMonth);
  }
  if (Array.isArray(patch.allowedAiProviders) && patch.allowedAiProviders.length > 0) {
    plan.allowedAiProviders = patch.allowedAiProviders;
  }
  if (Array.isArray(patch.allowedAiModels) && patch.allowedAiModels.length > 0) {
    plan.allowedAiModels = patch.allowedAiModels;
  }
  const boolKeys = [
    "githubIntegration",
    "customDomains",
    "priorityProcessing",
    "teamCollaboration",
    "advancedPermissions",
    "customInfrastructure",
    "prioritySupport",
    "isCustomPricing",
    "isActive"
  ];
  for (const key of boolKeys) {
    if (typeof patch[key] === "boolean") {
      plan[key] = patch[key];
    }
  }
  plan.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  return repo.updatePlan(planId, plan);
}
async function adjustCreditsByAdmin(params) {
  return adminAdjustCredits({
    userId: params.targetUserId,
    delta: params.delta,
    adminEmail: params.actorEmail,
    reason: params.reason
  });
}

// server/services/usageService.ts
var import_node_crypto10 = __toESM(require("node:crypto"), 1);
async function getOrCreateMonthlyUsage(userId, periodKey = getCurrentPeriodKey()) {
  const repo = getBillingRepository();
  const existing = await repo.getUsageRecord(userId, periodKey);
  if (existing) return existing;
  return repo.insertOrGetUsageRecord({
    id: import_node_crypto10.default.randomUUID(),
    userId,
    periodKey,
    aiTokens: 0,
    aiGenerations: 0,
    aiProviderUsage: {},
    cloudExecutionMinutes: 0,
    workspaceHours: 0,
    storageMb: 0,
    deploymentsCount: 0,
    projectCount: 0,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
}
async function getUsageHistory(userId) {
  return getBillingRepository().listUsageRecords(userId);
}
async function getUsageSummaryWithWarnings(userId, userEmail = "") {
  const sub = await getActiveSubscription(userId, userEmail);
  const [plan, usage, credits] = await Promise.all([
    getPlanById(sub.planId),
    getOrCreateMonthlyUsage(userId),
    getUserCreditBalance(userId)
  ]);
  const usedCredits = Math.max(0, credits.monthlyAllowance - credits.balance);
  const pct = (used, limit) => limit > 0 ? Math.min(100, Math.round(used / limit * 100)) : 0;
  const percentages = {
    credits: pct(usedCredits, credits.monthlyAllowance),
    cloudMinutes: pct(usage.cloudExecutionMinutes, plan.cloudExecutionMinutes),
    storageMb: pct(usage.storageMb, plan.storageLimitMb),
    deployments: pct(usage.deploymentsCount, plan.maxDeploymentsPerMonth),
    projects: pct(usage.projectCount, plan.maxProjects)
  };
  const warnings = [];
  const checkWarn = (metric, p, label) => {
    if (p >= 100) {
      warnings.push({
        metric,
        severity: "exceeded",
        percent: p,
        message: `${label} limit reached (100%). Upgrade your plan to unlock additional capacity.`
      });
    } else if (p >= 80) {
      warnings.push({
        metric,
        severity: "warning",
        percent: p,
        message: `${label} is at ${p}% of your monthly ${plan.name} plan allowance.`
      });
    }
  };
  checkWarn("credits", percentages.credits, "AI Credits");
  checkWarn("cloudMinutes", percentages.cloudMinutes, "Cloud Execution Minutes");
  checkWarn("storageMb", percentages.storageMb, "Storage Consumption");
  checkWarn("deployments", percentages.deployments, "Monthly Deployments");
  checkWarn("projects", percentages.projects, "Project Count");
  return {
    periodKey: usage.periodKey,
    plan,
    usage,
    credits: {
      balance: credits.balance,
      monthlyAllowance: credits.monthlyAllowance,
      usedThisPeriod: usedCredits
    },
    percentages,
    warnings
  };
}
async function assertCanUseAi(userId, modelId, providerId) {
  const sub = await getActiveSubscription(userId);
  const plan = await getPlanById(sub.planId);
  if (!plan.allowedAiProviders.includes(providerId)) {
    throw Object.assign(
      new Error(
        `AI provider "${providerId}" is not included in your ${plan.name} plan. Upgrade to Starter or Pro to enable multi-provider AI routing.`
      ),
      { status: 403, code: "PLAN_PROVIDER_RESTRICTED" }
    );
  }
  if (plan.allowedAiModels.length > 0 && !plan.allowedAiModels.includes(modelId) && plan.tier === "FREE") {
    throw Object.assign(
      new Error(
        `Model "${modelId}" requires Starter or Pro plan. Switch to a Gemini base model or upgrade your subscription.`
      ),
      { status: 403, code: "PLAN_MODEL_RESTRICTED" }
    );
  }
  const credits = await getUserCreditBalance(userId);
  if (credits.balance < 1) {
    throw Object.assign(
      new Error(
        `You have used all ${credits.monthlyAllowance} AI credits for this billing period. Upgrade your plan on the Pricing page to continue generating.`
      ),
      { status: 402, code: "USAGE_LIMIT_EXCEEDED" }
    );
  }
}
async function recordAiUsage(params) {
  const repo = getBillingRepository();
  const usage = await getOrCreateMonthlyUsage(params.userId);
  const estimatedTokens = Math.max(25, Math.ceil((params.inputChars + params.outputChars) / 4));
  const creditsCost = Math.max(1, Math.min(20, Math.ceil(estimatedTokens / 500)));
  const prevProvider = usage.aiProviderUsage[params.providerId] ?? { tokens: 0, generations: 0 };
  const nextProviderUsage = {
    ...usage.aiProviderUsage,
    [params.providerId]: {
      tokens: prevProvider.tokens + estimatedTokens,
      generations: prevProvider.generations + 1
    }
  };
  await repo.updateUsageRecord(usage.id, {
    aiTokens: usage.aiTokens + estimatedTokens,
    aiGenerations: usage.aiGenerations + 1,
    aiProviderUsage: nextProviderUsage,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  const current = await getUserCreditBalance(params.userId);
  const actualDeduct = Math.min(current.balance, creditsCost);
  if (actualDeduct > 0) {
    await consumeCredits({
      userId: params.userId,
      amount: actualDeduct,
      kind: "ai_usage",
      referenceId: params.modelId,
      description: `AI generation via ${params.modelId} (~${estimatedTokens} tokens)`
    });
  }
  return { estimatedTokens, creditsDeducted: actualDeduct };
}
async function assertCanUseCloud(userId) {
  const sub = await getActiveSubscription(userId);
  const [plan, usage] = await Promise.all([
    getPlanById(sub.planId),
    getOrCreateMonthlyUsage(userId)
  ]);
  if (usage.cloudExecutionMinutes >= plan.cloudExecutionMinutes) {
    throw Object.assign(
      new Error(
        `Monthly cloud execution limit (${plan.cloudExecutionMinutes} mins on ${plan.name} plan) reached. Upgrade your subscription for additional sandbox minutes.`
      ),
      { status: 402, code: "CLOUD_LIMIT_EXCEEDED" }
    );
  }
}
async function recordCloudUsage(userId, minutes, workspaceHoursDelta = 0) {
  const repo = getBillingRepository();
  const usage = await getOrCreateMonthlyUsage(userId);
  const safeMinutes = Math.max(0.1, Number(minutes.toFixed(2)));
  const nextMinutes = Number((usage.cloudExecutionMinutes + safeMinutes).toFixed(2));
  const nextHours = Number(
    (usage.workspaceHours + (workspaceHoursDelta > 0 ? workspaceHoursDelta : safeMinutes / 60)).toFixed(2)
  );
  await repo.updateUsageRecord(usage.id, {
    cloudExecutionMinutes: nextMinutes,
    workspaceHours: nextHours,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
}
async function assertCanCreateProject(userId, currentCount) {
  const repo = getBillingRepository();
  const sub = await getActiveSubscription(userId);
  const [plan, usage] = await Promise.all([
    getPlanById(sub.planId),
    getOrCreateMonthlyUsage(userId)
  ]);
  await repo.updateUsageRecord(usage.id, {
    projectCount: Math.max(0, Math.floor(currentCount)),
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  if (currentCount >= plan.maxProjects) {
    throw Object.assign(
      new Error(
        `Your ${plan.name} plan allows up to ${plan.maxProjects} active projects. Upgrade to create more workspaces.`
      ),
      { status: 403, code: "PROJECT_LIMIT_EXCEEDED" }
    );
  }
}
async function syncProjectMetrics(params) {
  const repo = getBillingRepository();
  const usage = await getOrCreateMonthlyUsage(params.userId);
  const patch = {
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  if (typeof params.projectCount === "number" && Number.isFinite(params.projectCount)) {
    patch.projectCount = Math.max(0, Math.floor(params.projectCount));
  }
  if (typeof params.storageMb === "number" && Number.isFinite(params.storageMb)) {
    patch.storageMb = Math.max(0, Number(params.storageMb.toFixed(2)));
  }
  return repo.updateUsageRecord(usage.id, patch);
}
async function assertAndRecordDeployment(userId) {
  const repo = getBillingRepository();
  const sub = await getActiveSubscription(userId);
  const [plan, usage] = await Promise.all([
    getPlanById(sub.planId),
    getOrCreateMonthlyUsage(userId)
  ]);
  if (usage.deploymentsCount >= plan.maxDeploymentsPerMonth) {
    throw Object.assign(
      new Error(
        `Monthly deployment limit (${plan.maxDeploymentsPerMonth} on ${plan.name} plan) reached. Upgrade to deploy more builds.`
      ),
      { status: 403, code: "DEPLOYMENT_LIMIT_EXCEEDED" }
    );
  }
  return repo.updateUsageRecord(usage.id, {
    deploymentsCount: usage.deploymentsCount + 1,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  });
}

// server/services/billingService.ts
async function getUserBillingOverview(userId, userEmail) {
  const subscription = await getActiveSubscription(userId, userEmail);
  const [
    plans,
    usageSummary,
    subscriptionHistory,
    payments,
    invoices,
    creditHistory,
    usageHistory
  ] = await Promise.all([
    getAllPlans(),
    getUsageSummaryWithWarnings(userId, userEmail),
    getSubscriptionHistory(userId),
    getUserPayments(userId),
    getUserInvoices(userId),
    getCreditHistory(userId),
    getUsageHistory(userId)
  ]);
  const paymentProviders = getPaymentProvidersStatus();
  return {
    subscription,
    plan: usageSummary.plan,
    plans,
    credits: usageSummary.credits,
    usage: usageSummary.usage,
    percentages: usageSummary.percentages,
    warnings: usageSummary.warnings,
    subscriptionHistory,
    usageHistory,
    payments,
    invoices,
    creditHistory,
    paymentProviders
  };
}

// server/services/platformOpsService.ts
var import_node_crypto12 = __toESM(require("node:crypto"), 1);

// server/services/workspaceService.ts
var import_node_crypto11 = __toESM(require("node:crypto"), 1);
var UUID_REGEX2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var ALLOWED_FRAMEWORKS = /* @__PURE__ */ new Set([
  "React + Vite",
  "Vite",
  "Next.js App",
  "Node.js",
  "Full-Stack API",
  "Analytics UI"
]);
var ALLOWED_STATUSES = /* @__PURE__ */ new Set(["Draft", "Building", "Ready", "Deployed"]);
var ALLOWED_VARIANTS = /* @__PURE__ */ new Set([
  "ledger",
  "commerce",
  "telemetry",
  "custom"
]);
var ALLOWED_LANGUAGES = /* @__PURE__ */ new Set([
  "typescript",
  "tsx",
  "javascript",
  "css",
  "json",
  "sql",
  "markdown",
  "html"
]);
var MAX_FILES_PER_BATCH = 100;
var MAX_SINGLE_FILE_BYTES = 1024 * 1024;
var MAX_BATCH_BYTES = 4 * 1024 * 1024;
function httpError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}
function isValidUuid2(value) {
  return typeof value === "string" && UUID_REGEX2.test(value.trim());
}
function assertValidUuid(value, field = "projectId") {
  if (!isValidUuid2(value)) {
    throw httpError(
      400,
      field === "projectId" ? "INVALID_PROJECT_ID" : "INVALID_ID",
      `Invalid ${field}: expected UUID.`
    );
  }
  return value.trim();
}
function validateWorkspaceFilePath(raw) {
  if (typeof raw !== "string") {
    throw httpError(400, "INVALID_FILE_PATH", "File path must be a string.");
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 240 || trimmed.startsWith("/") || trimmed.includes("..") || trimmed.includes("\\") || trimmed.includes("//") || trimmed.includes("\0")) {
    throw httpError(400, "INVALID_FILE_PATH", `Unsafe or invalid file path: "${trimmed}"`);
  }
  const segments = trimmed.split("/").filter(Boolean);
  if (segments.length === 0 || segments.some((s) => s === "." || s === "..")) {
    throw httpError(400, "INVALID_FILE_PATH", `Invalid file path segments in "${trimmed}"`);
  }
  const normalized = segments.join("/");
  const baseName = segments[segments.length - 1];
  if (/^\.env(\..+)?$/i.test(baseName) && !baseName.endsWith(".env.example")) {
    throw httpError(
      400,
      "INVALID_FILE_PATH",
      "Secret .env files cannot be stored in workspace source files. Use .env.example or environment configuration."
    );
  }
  return normalized;
}
function validateWorkspaceFolderPath(raw) {
  if (typeof raw !== "string") {
    throw httpError(400, "INVALID_FOLDER_PATH", "Folder path must be a string.");
  }
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed || trimmed === "root" || trimmed.length > 200 || trimmed.startsWith("/") || trimmed.includes("..") || trimmed.includes("\\") || trimmed.includes("//") || trimmed.includes("\0")) {
    throw httpError(400, "INVALID_FOLDER_PATH", `Unsafe or invalid folder path: "${trimmed}"`);
  }
  return trimmed;
}
function detectLanguage(filePath) {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".tsx")) return "tsx";
  if (lower.endsWith(".ts")) return "typescript";
  if (lower.endsWith(".jsx") || lower.endsWith(".js") || lower.endsWith(".mjs")) return "javascript";
  if (lower.endsWith(".css")) return "css";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".sql")) return "sql";
  if (lower.endsWith(".md")) return "markdown";
  if (lower.endsWith(".html")) return "html";
  return "typescript";
}
function parseFolderAndName(filePath) {
  const idx = filePath.lastIndexOf("/");
  if (idx === -1) {
    return { folder: "root", name: filePath };
  }
  return {
    folder: filePath.slice(0, idx),
    name: filePath.slice(idx + 1)
  };
}
function expandFolderHierarchy(folderPath, target) {
  if (!folderPath || folderPath === "root") return;
  const parts = folderPath.split("/").filter(Boolean);
  let acc = "";
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    target.add(acc);
  }
}
function sha256Hex2(content) {
  return import_node_crypto11.default.createHash("sha256").update(content, "utf8").digest("hex");
}
function slugifyProjectName(name) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 52);
  return base || "untitled-project";
}
function sanitizeAvatarUrl(raw) {
  if (raw === void 0) return void 0;
  if (raw === null) return null;
  if (typeof raw !== "string") {
    throw httpError(400, "INVALID_AVATAR_URL", "Avatar URL must be a string.");
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw httpError(400, "INVALID_AVATAR_URL", "Avatar URL is too long.");
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("bad protocol");
    }
    return parsed.toString();
  } catch {
    throw httpError(400, "INVALID_AVATAR_URL", "Avatar URL must use http(s) or a relative path.");
  }
}
function sanitizeFramework(raw) {
  if (typeof raw === "string" && ALLOWED_FRAMEWORKS.has(raw)) {
    return raw;
  }
  return "React + Vite";
}
function sanitizeStatus(raw) {
  if (typeof raw === "string" && ALLOWED_STATUSES.has(raw)) {
    return raw;
  }
  return "Draft";
}
function sanitizePreviewVariant(raw) {
  if (typeof raw === "string" && ALLOWED_VARIANTS.has(raw)) {
    return raw;
  }
  return "custom";
}
function sanitizeLanguage(raw, filePath) {
  if (typeof raw === "string" && ALLOWED_LANGUAGES.has(raw)) {
    return raw;
  }
  return detectLanguage(filePath);
}
function buildStarterFiles(name, slug, description, framework) {
  const isNodeOnly = framework === "Node.js";
  const entry = isNodeOnly ? {
    path: "src/index.js",
    language: "javascript",
    content: `import http from 'node:http';

const PORT = Number(process.env.PORT || 3000);
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ service: ${JSON.stringify(name)}, status: 'ok', path: req.url }));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(${JSON.stringify(name)} + ' listening on port ' + PORT);
});`
  } : {
    path: "src/App.tsx",
    language: "tsx",
    content: `export default function App() {
  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <div className="max-w-4xl mx-auto space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight">${name.replace(/[<>&"`]/g, "")}</h1>
        <p className="text-sm text-zinc-400">
          ${(description || "Workspace initialized. Prompt the AI builder to scaffold components and pages.").replace(/[<>&"`]/g, "")}
        </p>
      </div>
    </main>
  );
}`
  };
  const css = {
    path: "src/styles/globals.css",
    language: "css",
    content: `@import "tailwindcss";

body {
  background: #09090b;
  color: #f4f4f5;
}
`
  };
  const pkg = {
    path: "package.json",
    language: "json",
    content: JSON.stringify(
      {
        name: slug,
        version: "0.1.0",
        private: true,
        type: "module",
        scripts: isNodeOnly ? { dev: "node src/index.js", start: "node src/index.js" } : { dev: "vite --port 3000", build: "vite build" },
        dependencies: isNodeOnly ? {} : {
          react: "^19.0.1",
          "react-dom": "^19.0.1",
          "lucide-react": "^0.546.0"
        }
      },
      null,
      2
    )
  };
  return isNodeOnly ? [entry, pkg] : [entry, css, pkg];
}
function formatProfileDto(row) {
  const uiPrefs = row.ui_preferences && typeof row.ui_preferences === "object" ? row.ui_preferences : {};
  const importedRaw = uiPrefs.importedLocalProjects;
  const importedLocalProjects = {};
  if (importedRaw && typeof importedRaw === "object" && !Array.isArray(importedRaw)) {
    for (const [key, val] of Object.entries(importedRaw)) {
      if (val && typeof val === "object" && typeof val.projectId === "string") {
        importedLocalProjects[key] = {
          projectId: val.projectId,
          importedAt: typeof val.importedAt === "string" ? val.importedAt : row.updated_at
        };
      }
    }
  }
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name || "Developer",
    roleTitle: row.role_title || "Full-Stack Engineer",
    organization: row.organization || "",
    avatarUrl: row.avatar_url || "",
    appRole: row.app_role || "user",
    planTier: row.plan_tier || "FREE",
    uiPreferences: uiPrefs,
    importedLocalProjects,
    updatedAt: row.updated_at
  };
}
function formatSettingsDto(row, projectId) {
  if (!row) {
    return {
      projectId,
      defaultModelId: "gemini-4-hydrogen",
      aiTemperature: 0.4,
      customSystemPrompt: "Always generate modern React 19 functional components with TypeScript and Tailwind CSS v4.",
      buildCommand: "npm run build",
      outputDirectory: "dist",
      editorPreferences: {
        editorFont: "JetBrains Mono",
        tabSize: 2,
        wordWrap: "on",
        minimap: false
      }
    };
  }
  return {
    id: row.id,
    projectId: row.project_id,
    defaultModelId: row.default_model_id || "gemini-4-hydrogen",
    aiTemperature: Number(row.ai_temperature ?? 0.4),
    customSystemPrompt: row.custom_system_prompt ?? "",
    buildCommand: row.build_command || "npm run build",
    outputDirectory: row.output_directory || "dist",
    editorPreferences: row.editor_preferences && typeof row.editor_preferences === "object" ? row.editor_preferences : {},
    updatedAt: row.updated_at
  };
}
function formatFileDto(row) {
  return {
    id: row.id,
    name: row.name,
    path: row.path,
    folder: !row.folder || row.folder === "" ? "root" : row.folder,
    language: sanitizeLanguage(row.language, row.path),
    content: row.content ?? "",
    savedContent: row.content ?? "",
    modified: false,
    updatedAt: row.updated_at
  };
}
function formatVersionDto(row) {
  const snapshotRaw = Array.isArray(row.files_snapshot) ? row.files_snapshot : [];
  const filesSnapshot = snapshotRaw.map((f, idx) => {
    const cleanPath = f.path || `file_${idx}.ts`;
    const parsed = parseFolderAndName(cleanPath);
    return {
      id: f.id || `snap_${row.id}_${idx}`,
      name: f.name || parsed.name,
      path: cleanPath,
      folder: f.folder && f.folder !== "" ? f.folder : parsed.folder,
      language: sanitizeLanguage(f.language, cleanPath),
      content: typeof f.content === "string" ? f.content : "",
      savedContent: typeof f.content === "string" ? f.content : "",
      modified: false,
      updatedAt: f.updatedAt || row.created_at
    };
  });
  return {
    id: row.id,
    label: row.label,
    summary: row.summary || "",
    createdAt: row.created_at,
    modifiedFiles: Array.isArray(row.modified_files) ? row.modified_files : [],
    filesSnapshot
  };
}
function formatMessageDto(row) {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    timestamp: row.created_at,
    providerId: row.provider_id ?? void 0,
    modelId: row.model_id ?? void 0,
    changedFiles: Array.isArray(row.changed_files) && row.changed_files.length > 0 ? row.changed_files : void 0,
    attachments: Array.isArray(row.attachments) && row.attachments.length > 0 ? row.attachments : void 0,
    tokensInput: Number(row.tokens_input ?? 0) || void 0,
    tokensOutput: Number(row.tokens_output ?? 0) || void 0,
    creditsUsed: Number(row.credits_used ?? 0) || void 0,
    status: row.status,
    error: row.error_message ?? void 0,
    errorCode: row.error_code ?? void 0,
    pendingChanges: row.pending_changes && typeof row.pending_changes === "object" ? row.pending_changes : void 0
  };
}
function hydrateProjectDto(params) {
  return {
    id: params.project.id,
    name: params.project.name,
    slug: params.project.slug,
    description: params.project.description || "",
    framework: sanitizeFramework(params.project.framework),
    status: sanitizeStatus(params.project.status),
    updatedAt: params.project.updated_at,
    createdAt: params.project.created_at,
    previewUrl: params.project.preview_url || "",
    branch: params.project.branch || "main",
    repoName: params.project.repo_name || "",
    folders: Array.isArray(params.project.folders) ? params.project.folders : [],
    files: params.files.map(formatFileDto),
    messages: params.messages.map(formatMessageDto),
    versions: params.versions.map(formatVersionDto),
    previewVariant: sanitizePreviewVariant(params.project.preview_variant),
    settings: formatSettingsDto(params.settings, params.project.id)
  };
}
function throwIfSupabaseError(error, context) {
  if (!error) return;
  if (error.code === "23505") {
    throw httpError(409, "CONFLICT", `${context}: duplicate record.`);
  }
  throw httpError(500, "DATABASE_ERROR", `${context}: ${error.message}`);
}
function requireSingleRow(data, context) {
  if (!data) {
    throw httpError(500, "DATABASE_ERROR", `${context}: empty response returned.`);
  }
  return data;
}
function createSupabaseWorkspaceDbAdapter() {
  const client = () => getSupabaseAdminClient();
  return {
    async getProfile(userId) {
      const { data, error } = await client().from("user_profiles").select("*").eq("id", userId).maybeSingle();
      throwIfSupabaseError(error, "Failed to load user profile");
      return data ?? null;
    },
    async ensureProfile({ userId, email, displayName }) {
      const existing = await this.getProfile(userId);
      if (existing) return existing;
      const { data, error } = await client().from("user_profiles").upsert(
        {
          id: userId,
          email: email.toLowerCase(),
          display_name: displayName || email.split("@")[0] || "Developer"
        },
        { onConflict: "id" }
      ).select("*").single();
      throwIfSupabaseError(error, "Failed to initialize user profile");
      return requireSingleRow(data, "Failed to initialize user profile");
    },
    async updateProfile(userId, patch) {
      const { data, error } = await client().from("user_profiles").update(patch).eq("id", userId).select("*").single();
      throwIfSupabaseError(error, "Failed to update user profile");
      return requireSingleRow(data, "Failed to update user profile");
    },
    async listProjectsByUser(userId) {
      const { data, error } = await client().from("projects").select("*").eq("user_id", userId).order("updated_at", { ascending: false }).returns();
      throwIfSupabaseError(error, "Failed to list projects");
      return data ?? [];
    },
    async getProjectById(projectId) {
      const { data, error } = await client().from("projects").select("*").eq("id", projectId).maybeSingle();
      throwIfSupabaseError(error, "Failed to load project");
      return data ?? null;
    },
    async createProject(input) {
      const { data, error } = await client().from("projects").insert(input).select("*").single();
      throwIfSupabaseError(error, "Failed to create project");
      return requireSingleRow(data, "Failed to create project");
    },
    async updateProject(projectId, userId, patch) {
      const { data, error } = await client().from("projects").update({ ...patch, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", projectId).eq("user_id", userId).select("*").single();
      throwIfSupabaseError(error, "Failed to update project");
      return requireSingleRow(data, "Failed to update project");
    },
    async deleteProject(projectId, userId) {
      const { error } = await client().from("projects").delete().eq("id", projectId).eq("user_id", userId);
      throwIfSupabaseError(error, "Failed to delete project");
    },
    async listFilesByUser(userId) {
      const { data, error } = await client().from("project_files").select("*").eq("user_id", userId).order("path", { ascending: true }).returns();
      throwIfSupabaseError(error, "Failed to list workspace files");
      return data ?? [];
    },
    async listFilesByProject(projectId, userId) {
      const { data, error } = await client().from("project_files").select("*").eq("project_id", projectId).eq("user_id", userId).order("path", { ascending: true }).returns();
      throwIfSupabaseError(error, "Failed to load project files");
      return data ?? [];
    },
    async upsertFiles(rows) {
      if (rows.length === 0) return [];
      const { data, error } = await client().from("project_files").upsert(rows, { onConflict: "project_id,path" }).select("*").returns();
      throwIfSupabaseError(error, "Failed to save project files");
      return data ?? [];
    },
    async renameFile({ projectId, userId, oldPath, newPath, newName, newFolder, newLanguage }) {
      const { data, error } = await client().from("project_files").update({
        path: newPath,
        name: newName,
        folder: newFolder,
        language: newLanguage,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      }).eq("project_id", projectId).eq("user_id", userId).eq("path", oldPath).select("*").maybeSingle();
      throwIfSupabaseError(error, "Failed to rename file");
      return data ?? null;
    },
    async deleteFile(projectId, userId, filePath) {
      const { data, error } = await client().from("project_files").delete().eq("project_id", projectId).eq("user_id", userId).eq("path", filePath).select("id");
      throwIfSupabaseError(error, "Failed to delete file");
      return Array.isArray(data) && data.length > 0;
    },
    async deleteFilesByPaths(projectId, userId, paths) {
      if (paths.length === 0) return;
      const { error } = await client().from("project_files").delete().eq("project_id", projectId).eq("user_id", userId).in("path", paths);
      throwIfSupabaseError(error, "Failed to delete files");
    },
    async listVersionsByUser(userId) {
      const { data, error } = await client().from("project_versions").select("*").eq("user_id", userId).order("created_at", { ascending: false }).returns();
      throwIfSupabaseError(error, "Failed to load version history");
      return data ?? [];
    },
    async listVersionsByProject(projectId, userId) {
      const { data, error } = await client().from("project_versions").select("*").eq("project_id", projectId).eq("user_id", userId).order("created_at", { ascending: false }).returns();
      throwIfSupabaseError(error, "Failed to load project versions");
      return data ?? [];
    },
    async getVersionById(projectId, versionId, userId) {
      const { data, error } = await client().from("project_versions").select("*").eq("id", versionId).eq("project_id", projectId).eq("user_id", userId).maybeSingle();
      throwIfSupabaseError(error, "Failed to load version snapshot");
      return data ?? null;
    },
    async createVersion(input) {
      const { data, error } = await client().from("project_versions").insert(input).select("*").single();
      throwIfSupabaseError(error, "Failed to save version snapshot");
      return requireSingleRow(data, "Failed to save version snapshot");
    },
    async listSettingsByUser(userId) {
      const { data, error } = await client().from("project_settings").select("*").eq("user_id", userId).returns();
      throwIfSupabaseError(error, "Failed to load project settings");
      return data ?? [];
    },
    async getSettingsForProject(projectId, userId) {
      const query = client().from("project_settings").select("*").eq("user_id", userId);
      if (projectId === null) {
        const { data: data2, error: error2 } = await query.is("project_id", null).order("updated_at", { ascending: false }).order("created_at", { ascending: false }).limit(1).returns();
        throwIfSupabaseError(error2, "Failed to load settings");
        return data2?.[0] ?? null;
      }
      const { data, error } = await query.eq("project_id", projectId).maybeSingle();
      throwIfSupabaseError(error, "Failed to load settings");
      return data ?? null;
    },
    async upsertSettings(input) {
      if (input.project_id === null) {
        const updatePatch = {
          default_model_id: input.default_model_id,
          ai_temperature: input.ai_temperature,
          custom_system_prompt: input.custom_system_prompt,
          build_command: input.build_command,
          output_directory: input.output_directory,
          editor_preferences: input.editor_preferences
        };
        const existing = await this.getSettingsForProject(null, input.user_id);
        if (existing) {
          const { data: data2, error: error2 } = await client().from("project_settings").update(updatePatch).eq("id", existing.id).eq("user_id", input.user_id).select("*").single();
          throwIfSupabaseError(error2, "Failed to update user preferences");
          return requireSingleRow(data2, "Failed to update user preferences");
        }
        const { data: inserted, error: insertError } = await client().from("project_settings").insert(input).select("*").single();
        if (!insertError) {
          return requireSingleRow(inserted, "Failed to save user preferences");
        }
        if (insertError.code === "23505") {
          const winner = await this.getSettingsForProject(null, input.user_id);
          if (winner) {
            const { data: retried, error: retryError } = await client().from("project_settings").update(updatePatch).eq("id", winner.id).eq("user_id", input.user_id).select("*").single();
            throwIfSupabaseError(retryError, "Failed to update user preferences");
            return requireSingleRow(retried, "Failed to update user preferences");
          }
        }
        throwIfSupabaseError(insertError, "Failed to save user preferences");
        throw httpError(500, "DATABASE_ERROR", "Failed to save user preferences.");
      }
      const { data, error } = await client().from("project_settings").upsert(input, { onConflict: "project_id" }).select("*").single();
      throwIfSupabaseError(error, "Failed to save project settings");
      return requireSingleRow(data, "Failed to save project settings");
    },
    async listMessagesByUser(userId) {
      const { data, error } = await client().from("ai_generation_history").select("*").eq("user_id", userId).order("created_at", { ascending: true }).returns();
      throwIfSupabaseError(error, "Failed to load AI generation history");
      return data ?? [];
    },
    async listMessagesByProject(projectId, userId) {
      const { data, error } = await client().from("ai_generation_history").select("*").eq("project_id", projectId).eq("user_id", userId).order("created_at", { ascending: true }).returns();
      throwIfSupabaseError(error, "Failed to load project messages");
      return data ?? [];
    },
    async replaceProjectMessages(projectId, userId, messages) {
      if (messages.length === 0) {
        const { error: delError } = await client().from("ai_generation_history").delete().eq("project_id", projectId).eq("user_id", userId);
        throwIfSupabaseError(delError, "Failed to sync project messages");
        return [];
      }
      const baseMs = Date.now();
      const seenIds = /* @__PURE__ */ new Set();
      const rows = messages.map((m, index) => {
        const candidateId = typeof m.id === "string" && isValidUuid2(m.id) ? m.id.trim() : "";
        const id = candidateId && !seenIds.has(candidateId) ? candidateId : import_node_crypto11.default.randomUUID();
        seenIds.add(id);
        const createdAt = typeof m.created_at === "string" && m.created_at.trim() ? m.created_at.trim() : new Date(baseMs + index).toISOString();
        return {
          id,
          project_id: projectId,
          user_id: userId,
          role: m.role,
          content: m.content,
          provider_id: m.provider_id ?? null,
          model_id: m.model_id ?? null,
          changed_files: m.changed_files ?? [],
          pending_changes: m.pending_changes ?? null,
          attachments: m.attachments ?? [],
          tokens_input: m.tokens_input ?? 0,
          tokens_output: m.tokens_output ?? 0,
          credits_used: m.credits_used ?? 0,
          status: m.status,
          error_message: m.error_message ?? null,
          error_code: m.error_code ?? null,
          created_at: createdAt
        };
      });
      const { data: savedRows, error: upsertError } = await client().from("ai_generation_history").upsert(rows, { onConflict: "id" }).select("*").order("created_at", { ascending: true }).returns();
      throwIfSupabaseError(upsertError, "Failed to save project messages");
      const keepList = `(${rows.map((r) => r.id).join(",")})`;
      const { error: pruneError } = await client().from("ai_generation_history").delete().eq("project_id", projectId).eq("user_id", userId).not("id", "in", keepList);
      throwIfSupabaseError(pruneError, "Failed to prune removed project messages");
      return savedRows ?? [];
    },
    async logActivity(input) {
      try {
        await client().from("user_activity_logs").insert({
          user_id: input.user_id,
          project_id: input.project_id ?? null,
          action: input.action,
          resource_type: input.resource_type,
          resource_id: input.resource_id ?? null,
          severity: "info",
          metadata: input.metadata ?? {}
        });
      } catch {
      }
    }
  };
}
function createWorkspaceService(customAdapter) {
  const db = customAdapter ?? createSupabaseWorkspaceDbAdapter();
  async function requireOwnedProject(projectIdRaw, userId) {
    const projectId = assertValidUuid(projectIdRaw, "projectId");
    const project = await db.getProjectById(projectId);
    if (!project) {
      throw httpError(404, "PROJECT_NOT_FOUND", "Project not found.");
    }
    if (project.user_id !== userId) {
      throw httpError(
        403,
        "PROJECT_FORBIDDEN",
        "Forbidden: you do not have permission to access this project."
      );
    }
    return project;
  }
  async function ensureUniqueSlug(userId, desiredName, excludeProjectId) {
    const existing = await db.listProjectsByUser(userId);
    const usedSlugs = new Set(
      existing.filter((p) => p.id !== excludeProjectId).map((p) => p.slug.toLowerCase())
    );
    const base = slugifyProjectName(desiredName);
    if (!usedSlugs.has(base)) return base;
    let counter = 2;
    while (usedSlugs.has(`${base}-${counter}`)) {
      counter++;
    }
    return `${base}-${counter}`;
  }
  async function hydrateSingleProject(project, userId) {
    const [files, versions, settings, messages] = await Promise.all([
      db.listFilesByProject(project.id, userId),
      db.listVersionsByProject(project.id, userId),
      db.getSettingsForProject(project.id, userId),
      db.listMessagesByProject(project.id, userId)
    ]);
    return hydrateProjectDto({ project, files, versions, settings, messages });
  }
  return {
    async getUserProfileAndPreferences(authUser) {
      const profileRow = await db.ensureProfile({
        userId: authUser.userId,
        email: authUser.email,
        displayName: authUser.displayName
      });
      const globalSettingsRow = await db.getSettingsForProject(null, authUser.userId);
      return {
        profile: formatProfileDto(profileRow),
        preferences: formatSettingsDto(globalSettingsRow, null)
      };
    },
    async updateUserProfileAndPreferences(authUser, body) {
      const existing = await db.ensureProfile({
        userId: authUser.userId,
        email: authUser.email,
        displayName: authUser.displayName
      });
      const patch = {};
      if (typeof body.displayName === "string") {
        const trimmed = body.displayName.trim().slice(0, 80);
        if (!trimmed) throw httpError(400, "INVALID_PROFILE", "Display name cannot be empty.");
        patch.display_name = trimmed;
      }
      if (typeof body.roleTitle === "string") {
        patch.role_title = body.roleTitle.trim().slice(0, 80) || "Full-Stack Engineer";
      }
      if (body.organization !== void 0) {
        patch.organization = typeof body.organization === "string" && body.organization.trim() ? body.organization.trim().slice(0, 100) : null;
      }
      const nextAvatar = sanitizeAvatarUrl(body.avatarUrl);
      if (nextAvatar !== void 0) {
        patch.avatar_url = nextAvatar;
      }
      if (body.uiPreferences && typeof body.uiPreferences === "object" && !Array.isArray(body.uiPreferences)) {
        const merged = {
          ...existing.ui_preferences ?? {},
          ...body.uiPreferences
        };
        if (existing.ui_preferences && "importedLocalProjects" in existing.ui_preferences) {
          merged.importedLocalProjects = existing.ui_preferences.importedLocalProjects;
        }
        patch.ui_preferences = merged;
      }
      const updatedProfile = Object.keys(patch).length > 0 ? await db.updateProfile(authUser.userId, patch) : existing;
      let updatedPrefsRow = await db.getSettingsForProject(null, authUser.userId);
      if (body.preferences && typeof body.preferences === "object") {
        const current = formatSettingsDto(updatedPrefsRow, null);
        const temp = typeof body.preferences.aiTemperature === "number" && Number.isFinite(body.preferences.aiTemperature) ? Math.min(2, Math.max(0, body.preferences.aiTemperature)) : current.aiTemperature;
        updatedPrefsRow = await db.upsertSettings({
          project_id: null,
          user_id: authUser.userId,
          default_model_id: typeof body.preferences.defaultModelId === "string" && body.preferences.defaultModelId.trim() ? body.preferences.defaultModelId.trim().slice(0, 80) : current.defaultModelId,
          ai_temperature: temp,
          custom_system_prompt: typeof body.preferences.customSystemPrompt === "string" ? body.preferences.customSystemPrompt.slice(0, 4e3) : current.customSystemPrompt,
          build_command: typeof body.preferences.buildCommand === "string" && body.preferences.buildCommand.trim() ? body.preferences.buildCommand.trim().slice(0, 200) : current.buildCommand,
          output_directory: typeof body.preferences.outputDirectory === "string" && body.preferences.outputDirectory.trim() ? body.preferences.outputDirectory.trim().slice(0, 120) : current.outputDirectory,
          editor_preferences: body.preferences.editorPreferences && typeof body.preferences.editorPreferences === "object" && !Array.isArray(body.preferences.editorPreferences) ? {
            ...current.editorPreferences,
            ...body.preferences.editorPreferences
          } : current.editorPreferences
        });
      }
      await db.logActivity({
        user_id: authUser.userId,
        action: "profile.updated",
        resource_type: "user_profile",
        resource_id: authUser.userId
      });
      return {
        profile: formatProfileDto(updatedProfile),
        preferences: formatSettingsDto(updatedPrefsRow, null)
      };
    },
    async listUserProjects(userId) {
      const [projects, allFiles, allVersions, allSettings, allMessages] = await Promise.all([
        db.listProjectsByUser(userId),
        db.listFilesByUser(userId),
        db.listVersionsByUser(userId),
        db.listSettingsByUser(userId),
        db.listMessagesByUser(userId)
      ]);
      const filesByProject = /* @__PURE__ */ new Map();
      for (const f of allFiles) {
        const list = filesByProject.get(f.project_id) ?? [];
        list.push(f);
        filesByProject.set(f.project_id, list);
      }
      const versionsByProject = /* @__PURE__ */ new Map();
      for (const v of allVersions) {
        const list = versionsByProject.get(v.project_id) ?? [];
        list.push(v);
        versionsByProject.set(v.project_id, list);
      }
      const settingsByProject = /* @__PURE__ */ new Map();
      for (const s of allSettings) {
        if (s.project_id) settingsByProject.set(s.project_id, s);
      }
      const messagesByProject = /* @__PURE__ */ new Map();
      for (const m of allMessages) {
        const list = messagesByProject.get(m.project_id) ?? [];
        list.push(m);
        messagesByProject.set(m.project_id, list);
      }
      return projects.map(
        (project) => hydrateProjectDto({
          project,
          files: filesByProject.get(project.id) ?? [],
          versions: versionsByProject.get(project.id) ?? [],
          settings: settingsByProject.get(project.id) ?? null,
          messages: messagesByProject.get(project.id) ?? []
        })
      );
    },
    async getProject(projectId, userId) {
      const project = await requireOwnedProject(projectId, userId);
      return hydrateSingleProject(project, userId);
    },
    async createProject(authUser, body) {
      const existingProjects = await db.listProjectsByUser(authUser.userId);
      await assertCanCreateProject(authUser.userId, existingProjects.length);
      await db.ensureProfile({
        userId: authUser.userId,
        email: authUser.email,
        displayName: authUser.displayName
      });
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
      if (!name) {
        throw httpError(400, "INVALID_PROJECT_NAME", "Project name is required.");
      }
      const description = typeof body.description === "string" ? body.description.trim().slice(0, 2e3) : "Full-stack workspace scaffolded with ProjectForge AI.";
      const framework = sanitizeFramework(body.framework);
      const previewVariant = sanitizePreviewVariant(body.previewVariant);
      const slug = await ensureUniqueSlug(authUser.userId, name);
      const branch = typeof body.branch === "string" && body.branch.trim() ? body.branch.trim().slice(0, 80) : "main";
      const repoName = typeof body.repoName === "string" && body.repoName.trim() ? body.repoName.trim().slice(0, 160) : null;
      const folderSet = /* @__PURE__ */ new Set();
      if (Array.isArray(body.folders)) {
        for (const f of body.folders) {
          if (typeof f === "string" && f.trim() && f.trim() !== "root") {
            expandFolderHierarchy(validateWorkspaceFolderPath(f), folderSet);
          }
        }
      }
      const rawFiles = Array.isArray(body.files) && body.files.length > 0 ? body.files : buildStarterFiles(name, slug, description, framework);
      if (rawFiles.length > MAX_FILES_PER_BATCH) {
        throw httpError(400, "TOO_MANY_FILES", `Maximum ${MAX_FILES_PER_BATCH} files allowed per project creation.`);
      }
      let totalBytes = 0;
      const preparedFiles = rawFiles.map((rf) => {
        const cleanPath = validateWorkspaceFilePath(rf.path);
        const content = typeof rf.content === "string" ? rf.content : "";
        if (content.length > MAX_SINGLE_FILE_BYTES) {
          throw httpError(400, "FILE_TOO_LARGE", `File "${cleanPath}" exceeds 1 MB limit.`);
        }
        totalBytes += content.length;
        if (totalBytes > MAX_BATCH_BYTES) {
          throw httpError(400, "PAYLOAD_TOO_LARGE", "Project files payload exceeds 4 MB limit.");
        }
        const parsed = parseFolderAndName(cleanPath);
        expandFolderHierarchy(parsed.folder, folderSet);
        return {
          path: cleanPath,
          name: parsed.name,
          folder: parsed.folder,
          language: sanitizeLanguage(rf.language, cleanPath),
          content,
          sha256: sha256Hex2(content)
        };
      });
      const createdProject = await db.createProject({
        user_id: authUser.userId,
        name,
        slug,
        description,
        framework,
        status: "Draft",
        preview_variant: previewVariant,
        preview_url: `https://${slug}.preview.projectforge.dev`,
        branch,
        repo_name: repoName,
        folders: Array.from(folderSet)
      });
      const savedFiles = await db.upsertFiles(
        preparedFiles.map((f) => ({
          project_id: createdProject.id,
          user_id: authUser.userId,
          ...f
        }))
      );
      const baselineVersion = await db.createVersion({
        project_id: createdProject.id,
        user_id: authUser.userId,
        label: "v1.0 Initial Scaffold",
        summary: "Created initial workspace starter files",
        modified_files: savedFiles.map((f) => f.path),
        files_snapshot: savedFiles.map((f) => ({
          id: f.id,
          name: f.name,
          path: f.path,
          folder: f.folder,
          language: f.language,
          content: f.content,
          updatedAt: f.updated_at
        }))
      });
      const globalSettings = formatSettingsDto(
        await db.getSettingsForProject(null, authUser.userId),
        createdProject.id
      );
      const settingsRow = await db.upsertSettings({
        project_id: createdProject.id,
        user_id: authUser.userId,
        default_model_id: typeof body.settings?.defaultModelId === "string" && body.settings.defaultModelId.trim() ? body.settings.defaultModelId.trim().slice(0, 80) : globalSettings.defaultModelId,
        ai_temperature: typeof body.settings?.aiTemperature === "number" && Number.isFinite(body.settings.aiTemperature) ? Math.min(2, Math.max(0, body.settings.aiTemperature)) : globalSettings.aiTemperature,
        custom_system_prompt: typeof body.settings?.customSystemPrompt === "string" ? body.settings.customSystemPrompt.slice(0, 4e3) : globalSettings.customSystemPrompt,
        build_command: typeof body.settings?.buildCommand === "string" && body.settings.buildCommand.trim() ? body.settings.buildCommand.trim().slice(0, 200) : globalSettings.buildCommand,
        output_directory: typeof body.settings?.outputDirectory === "string" && body.settings.outputDirectory.trim() ? body.settings.outputDirectory.trim().slice(0, 120) : globalSettings.outputDirectory,
        editor_preferences: body.settings?.editorPreferences && typeof body.settings.editorPreferences === "object" && !Array.isArray(body.settings.editorPreferences) ? body.settings.editorPreferences : globalSettings.editorPreferences
      });
      const inferProvider = (modelId) => {
        if (!modelId) return null;
        if (modelId.startsWith("gpt-")) return "openai";
        if (modelId.startsWith("claude-")) return "anthropic";
        return "gemini";
      };
      const initialMessages = [];
      if (typeof body.initialPrompt === "string" && body.initialPrompt.trim()) {
        initialMessages.push({
          role: "user",
          content: body.initialPrompt.trim().slice(0, 1e4),
          provider_id: inferProvider(settingsRow.default_model_id),
          model_id: settingsRow.default_model_id,
          changed_files: [],
          pending_changes: null,
          attachments: [],
          status: "completed",
          error_message: null,
          error_code: null
        });
      }
      initialMessages.push({
        role: "assistant",
        content: `Initialized "${name}" (${framework}). Ask me to generate pages, components, or modify existing files.`,
        provider_id: inferProvider(settingsRow.default_model_id),
        model_id: settingsRow.default_model_id,
        changed_files: [],
        pending_changes: null,
        attachments: [],
        status: "completed",
        error_message: null,
        error_code: null
      });
      const savedMessages = await db.replaceProjectMessages(
        createdProject.id,
        authUser.userId,
        initialMessages
      );
      await db.logActivity({
        user_id: authUser.userId,
        project_id: createdProject.id,
        action: "project.created",
        resource_type: "project",
        resource_id: createdProject.id,
        metadata: { name, framework, fileCount: savedFiles.length }
      });
      return hydrateProjectDto({
        project: createdProject,
        files: savedFiles,
        versions: [baselineVersion],
        settings: settingsRow,
        messages: savedMessages
      });
    },
    async updateProject(projectId, userId, body) {
      const existing = await requireOwnedProject(projectId, userId);
      const patch = {};
      if (typeof body.name === "string") {
        const trimmed = body.name.trim().slice(0, 100);
        if (!trimmed) throw httpError(400, "INVALID_PROJECT_NAME", "Project name cannot be empty.");
        patch.name = trimmed;
        if (trimmed !== existing.name) {
          patch.slug = await ensureUniqueSlug(userId, trimmed, existing.id);
        }
      }
      if (typeof body.description === "string") {
        patch.description = body.description.trim().slice(0, 2e3);
      }
      if (body.framework !== void 0) {
        if (typeof body.framework !== "string" || !ALLOWED_FRAMEWORKS.has(body.framework)) {
          throw httpError(400, "INVALID_FRAMEWORK", "Unsupported project framework.");
        }
        patch.framework = body.framework;
      }
      if (body.status !== void 0) {
        if (typeof body.status !== "string" || !ALLOWED_STATUSES.has(body.status)) {
          throw httpError(400, "INVALID_STATUS", "Unsupported project status.");
        }
        patch.status = body.status;
      }
      if (body.previewVariant !== void 0) {
        patch.preview_variant = sanitizePreviewVariant(body.previewVariant);
      }
      if (typeof body.previewUrl === "string") {
        patch.preview_url = body.previewUrl.trim().slice(0, 400);
      }
      if (typeof body.branch === "string" && body.branch.trim()) {
        patch.branch = body.branch.trim().slice(0, 80);
      }
      if (body.repoName !== void 0) {
        patch.repo_name = typeof body.repoName === "string" && body.repoName.trim() ? body.repoName.trim().slice(0, 160) : null;
      }
      if (Array.isArray(body.folders)) {
        const folderSet = /* @__PURE__ */ new Set();
        for (const f of body.folders) {
          if (typeof f === "string" && f.trim() && f.trim() !== "root") {
            expandFolderHierarchy(validateWorkspaceFolderPath(f), folderSet);
          }
        }
        patch.folders = Array.from(folderSet);
      }
      const updated = Object.keys(patch).length > 0 ? await db.updateProject(existing.id, userId, patch) : existing;
      await db.logActivity({
        user_id: userId,
        project_id: existing.id,
        action: "project.updated",
        resource_type: "project",
        resource_id: existing.id
      });
      return hydrateSingleProject(updated, userId);
    },
    async deleteProject(projectId, userId) {
      const existing = await requireOwnedProject(projectId, userId);
      await db.deleteProject(existing.id, userId);
      await db.logActivity({
        user_id: userId,
        action: "project.deleted",
        resource_type: "project",
        resource_id: existing.id,
        metadata: { name: existing.name }
      });
      return { ok: true, deletedId: existing.id };
    },
    async upsertSingleFile(projectId, userId, body) {
      const project = await requireOwnedProject(projectId, userId);
      const cleanPath = validateWorkspaceFilePath(body.path);
      const content = typeof body.content === "string" ? body.content : "";
      if (content.length > MAX_SINGLE_FILE_BYTES) {
        throw httpError(400, "FILE_TOO_LARGE", "File content exceeds 1 MB limit.");
      }
      const parsed = parseFolderAndName(cleanPath);
      const language = sanitizeLanguage(body.language, cleanPath);
      const folderSet = new Set(Array.isArray(project.folders) ? project.folders : []);
      expandFolderHierarchy(parsed.folder, folderSet);
      const [saved] = await db.upsertFiles([
        {
          project_id: project.id,
          user_id: userId,
          path: cleanPath,
          name: parsed.name,
          folder: parsed.folder,
          language,
          content,
          sha256: sha256Hex2(content)
        }
      ]);
      await db.updateProject(project.id, userId, { folders: Array.from(folderSet) });
      return {
        file: formatFileDto(saved),
        folders: Array.from(folderSet)
      };
    },
    async saveFilesBatch(projectId, userId, body) {
      const project = await requireOwnedProject(projectId, userId);
      const incomingFiles = Array.isArray(body.files) ? body.files : [];
      const incomingDeletes = Array.isArray(body.deletedPaths) ? body.deletedPaths : [];
      if (incomingFiles.length > MAX_FILES_PER_BATCH) {
        throw httpError(400, "TOO_MANY_FILES", `Batch save limited to ${MAX_FILES_PER_BATCH} files.`);
      }
      const folderSet = new Set(Array.isArray(project.folders) ? project.folders : []);
      if (Array.isArray(body.folders)) {
        for (const f of body.folders) {
          if (typeof f === "string" && f.trim() && f.trim() !== "root") {
            expandFolderHierarchy(validateWorkspaceFolderPath(f), folderSet);
          }
        }
      }
      let totalBytes = 0;
      const upsertRows = [];
      for (const item of incomingFiles) {
        const cleanPath = validateWorkspaceFilePath(item.path);
        const content = typeof item.content === "string" ? item.content : "";
        if (content.length > MAX_SINGLE_FILE_BYTES) {
          throw httpError(400, "FILE_TOO_LARGE", `File "${cleanPath}" exceeds 1 MB limit.`);
        }
        totalBytes += content.length;
        if (totalBytes > MAX_BATCH_BYTES) {
          throw httpError(400, "PAYLOAD_TOO_LARGE", "Batch file save exceeds 4 MB limit.");
        }
        const parsed = parseFolderAndName(cleanPath);
        expandFolderHierarchy(parsed.folder, folderSet);
        upsertRows.push({
          project_id: project.id,
          user_id: userId,
          path: cleanPath,
          name: parsed.name,
          folder: parsed.folder,
          language: sanitizeLanguage(item.language, cleanPath),
          content,
          sha256: sha256Hex2(content)
        });
      }
      const cleanDeletes = incomingDeletes.map((p) => validateWorkspaceFilePath(p));
      if (cleanDeletes.length > 0) {
        await db.deleteFilesByPaths(project.id, userId, cleanDeletes);
      }
      if (upsertRows.length > 0) {
        await db.upsertFiles(upsertRows);
      }
      const projectPatch = {
        folders: Array.from(folderSet)
      };
      if (typeof body.status === "string" && ALLOWED_STATUSES.has(body.status)) {
        projectPatch.status = body.status;
      }
      const updatedProject = await db.updateProject(project.id, userId, projectPatch);
      const allCurrentFiles = await db.listFilesByProject(project.id, userId);
      let createdVersion = null;
      if (body.createVersionSnapshot === true) {
        const existingVersions = await db.listVersionsByProject(project.id, userId);
        const modifiedPaths = [
          ...upsertRows.map((r) => r.path),
          ...cleanDeletes
        ];
        const label = typeof body.snapshotLabel === "string" && body.snapshotLabel.trim() ? body.snapshotLabel.trim().slice(0, 120) : `v1.${existingVersions.length} Saved`;
        const summary = typeof body.snapshotSummary === "string" && body.snapshotSummary.trim() ? body.snapshotSummary.trim().slice(0, 500) : `Saved ${modifiedPaths.length || allCurrentFiles.length} file(s)`;
        createdVersion = await db.createVersion({
          project_id: project.id,
          user_id: userId,
          label,
          summary,
          modified_files: modifiedPaths,
          files_snapshot: allCurrentFiles.map((f) => ({
            id: f.id,
            name: f.name,
            path: f.path,
            folder: f.folder,
            language: f.language,
            content: f.content,
            updatedAt: f.updated_at
          }))
        });
      }
      const hydrated = await hydrateSingleProject(updatedProject, userId);
      return {
        project: hydrated,
        savedPaths: upsertRows.map((r) => r.path),
        deletedPaths: cleanDeletes,
        version: createdVersion ? formatVersionDto(createdVersion) : null
      };
    },
    async renameProjectFile(projectId, userId, body) {
      const project = await requireOwnedProject(projectId, userId);
      const oldPath = validateWorkspaceFilePath(body.oldPath);
      const newPath = validateWorkspaceFilePath(body.newPath);
      const files = await db.listFilesByProject(project.id, userId);
      const source = files.find((f) => f.path === oldPath);
      if (!source) {
        throw httpError(404, "FILE_NOT_FOUND", `File "${oldPath}" not found.`);
      }
      if (oldPath !== newPath && files.some((f) => f.path === newPath)) {
        throw httpError(409, "FILE_EXISTS", `A file already exists at "${newPath}".`);
      }
      const parsed = parseFolderAndName(newPath);
      const newLang = detectLanguage(newPath);
      const folderSet = new Set(Array.isArray(project.folders) ? project.folders : []);
      expandFolderHierarchy(parsed.folder, folderSet);
      const renamed = await db.renameFile({
        projectId: project.id,
        userId,
        oldPath,
        newPath,
        newName: parsed.name,
        newFolder: parsed.folder,
        newLanguage: newLang
      });
      if (!renamed) {
        throw httpError(404, "FILE_NOT_FOUND", `File "${oldPath}" could not be renamed.`);
      }
      await db.updateProject(project.id, userId, { folders: Array.from(folderSet) });
      return {
        file: formatFileDto(renamed),
        folders: Array.from(folderSet)
      };
    },
    async deleteProjectFile(projectId, userId, rawPath) {
      const project = await requireOwnedProject(projectId, userId);
      const filePath = validateWorkspaceFilePath(rawPath);
      const deleted = await db.deleteFile(project.id, userId, filePath);
      if (!deleted) {
        throw httpError(404, "FILE_NOT_FOUND", `File "${filePath}" not found.`);
      }
      await db.updateProject(project.id, userId, {});
      await db.logActivity({
        user_id: userId,
        project_id: project.id,
        action: "file.deleted",
        resource_type: "project_file",
        metadata: { path: filePath }
      });
      return { ok: true, deletedPath: filePath };
    },
    async createProjectFolder(projectId, userId, rawFolderPath) {
      const project = await requireOwnedProject(projectId, userId);
      const folderPath = validateWorkspaceFolderPath(rawFolderPath);
      const folderSet = new Set(Array.isArray(project.folders) ? project.folders : []);
      expandFolderHierarchy(folderPath, folderSet);
      const nextFolders = Array.from(folderSet);
      await db.updateProject(project.id, userId, { folders: nextFolders });
      return { folders: nextFolders };
    },
    async renameProjectFolder(projectId, userId, body) {
      const project = await requireOwnedProject(projectId, userId);
      const oldFolder = validateWorkspaceFolderPath(body.oldFolderPath);
      const newFolder = validateWorkspaceFolderPath(body.newFolderPath);
      const existingFolders = Array.isArray(project.folders) ? project.folders : [];
      const nextFolderSet = /* @__PURE__ */ new Set();
      for (const f of existingFolders) {
        if (f === oldFolder || f.startsWith(`${oldFolder}/`)) {
          const suffix = f.slice(oldFolder.length);
          expandFolderHierarchy(`${newFolder}${suffix}`, nextFolderSet);
        } else {
          expandFolderHierarchy(f, nextFolderSet);
        }
      }
      expandFolderHierarchy(newFolder, nextFolderSet);
      const files = await db.listFilesByProject(project.id, userId);
      const affected = files.filter((f) => f.path.startsWith(`${oldFolder}/`));
      for (const file of affected) {
        const nextFilePath = `${newFolder}${file.path.slice(oldFolder.length)}`;
        if (files.some((other) => other.path === nextFilePath && other.id !== file.id)) {
          throw httpError(409, "FILE_EXISTS", `Destination path collision at "${nextFilePath}".`);
        }
      }
      for (const file of affected) {
        const nextFilePath = `${newFolder}${file.path.slice(oldFolder.length)}`;
        const parsed = parseFolderAndName(nextFilePath);
        await db.renameFile({
          projectId: project.id,
          userId,
          oldPath: file.path,
          newPath: nextFilePath,
          newName: parsed.name,
          newFolder: parsed.folder,
          newLanguage: sanitizeLanguage(file.language, nextFilePath)
        });
      }
      const nextFolders = Array.from(nextFolderSet);
      const updated = await db.updateProject(project.id, userId, { folders: nextFolders });
      return hydrateSingleProject(updated, userId);
    },
    async deleteProjectFolder(projectId, userId, body) {
      const project = await requireOwnedProject(projectId, userId);
      const folderPath = validateWorkspaceFolderPath(body.folderPath);
      const deleteFiles = Boolean(body.deleteFiles ?? true);
      const files = await db.listFilesByProject(project.id, userId);
      const childPaths = files.filter((f) => f.path.startsWith(`${folderPath}/`)).map((f) => f.path);
      if (childPaths.length > 0 && !deleteFiles) {
        throw httpError(
          409,
          "FOLDER_NOT_EMPTY",
          "Folder still contains files. Confirm recursive deletion or move files first."
        );
      }
      if (childPaths.length > 0 && deleteFiles) {
        await db.deleteFilesByPaths(project.id, userId, childPaths);
      }
      const nextFolders = (Array.isArray(project.folders) ? project.folders : []).filter(
        (f) => f !== folderPath && !f.startsWith(`${folderPath}/`)
      );
      const updated = await db.updateProject(project.id, userId, { folders: nextFolders });
      return hydrateSingleProject(updated, userId);
    },
    async listProjectVersions(projectId, userId) {
      const project = await requireOwnedProject(projectId, userId);
      const rows = await db.listVersionsByProject(project.id, userId);
      return rows.map(formatVersionDto);
    },
    async createProjectVersion(projectId, userId, body) {
      const project = await requireOwnedProject(projectId, userId);
      const existingVersions = await db.listVersionsByProject(project.id, userId);
      let snapshotFiles;
      if (Array.isArray(body.files) && body.files.length > 0) {
        if (body.files.length > MAX_FILES_PER_BATCH) {
          throw httpError(400, "TOO_MANY_FILES", `Snapshot limited to ${MAX_FILES_PER_BATCH} files.`);
        }
        let totalBytes = 0;
        snapshotFiles = body.files.map((item) => {
          const cleanPath = validateWorkspaceFilePath(item.path);
          const content = typeof item.content === "string" ? item.content : "";
          totalBytes += content.length;
          if (totalBytes > MAX_BATCH_BYTES) {
            throw httpError(400, "PAYLOAD_TOO_LARGE", "Snapshot exceeds 4 MB limit.");
          }
          const parsed = parseFolderAndName(cleanPath);
          return {
            name: parsed.name,
            path: cleanPath,
            folder: parsed.folder,
            language: sanitizeLanguage(item.language, cleanPath),
            content,
            updatedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
        });
      } else {
        const currentFiles = await db.listFilesByProject(project.id, userId);
        snapshotFiles = currentFiles.map((f) => ({
          id: f.id,
          name: f.name,
          path: f.path,
          folder: f.folder,
          language: f.language,
          content: f.content,
          updatedAt: f.updated_at
        }));
      }
      const modifiedFiles = Array.isArray(body.modifiedFiles) ? body.modifiedFiles.filter((m) => typeof m === "string") : [];
      const created = await db.createVersion({
        project_id: project.id,
        user_id: userId,
        label: typeof body.label === "string" && body.label.trim() ? body.label.trim().slice(0, 120) : `v1.${existingVersions.length} Snapshot`,
        summary: typeof body.summary === "string" && body.summary.trim() ? body.summary.trim().slice(0, 500) : "Manual checkpoint saved from workspace",
        modified_files: modifiedFiles,
        files_snapshot: snapshotFiles
      });
      await db.logActivity({
        user_id: userId,
        project_id: project.id,
        action: "project.version_created",
        resource_type: "project_version",
        resource_id: created.id,
        metadata: { label: created.label }
      });
      return formatVersionDto(created);
    },
    async restoreProjectVersion(projectId, versionIdRaw, userId) {
      const project = await requireOwnedProject(projectId, userId);
      const versionId = assertValidUuid(versionIdRaw, "versionId");
      const targetVersion = await db.getVersionById(project.id, versionId, userId);
      if (!targetVersion) {
        throw httpError(404, "VERSION_NOT_FOUND", "Version snapshot not found for this project.");
      }
      const snapshotRaw = Array.isArray(targetVersion.files_snapshot) ? targetVersion.files_snapshot : [];
      const currentFiles = await db.listFilesByProject(project.id, userId);
      const targetPaths = /* @__PURE__ */ new Set();
      const folderSet = /* @__PURE__ */ new Set();
      const upsertRows = [];
      for (const sf of snapshotRaw) {
        const cleanPath = validateWorkspaceFilePath(sf.path);
        const content = typeof sf.content === "string" ? sf.content : "";
        const parsed = parseFolderAndName(cleanPath);
        expandFolderHierarchy(parsed.folder, folderSet);
        targetPaths.add(cleanPath);
        upsertRows.push({
          project_id: project.id,
          user_id: userId,
          path: cleanPath,
          name: parsed.name,
          folder: parsed.folder,
          language: sanitizeLanguage(sf.language, cleanPath),
          content,
          sha256: sha256Hex2(content)
        });
      }
      const pathsToRemove = currentFiles.filter((f) => !targetPaths.has(f.path)).map((f) => f.path);
      if (pathsToRemove.length > 0) {
        await db.deleteFilesByPaths(project.id, userId, pathsToRemove);
      }
      if (upsertRows.length > 0) {
        await db.upsertFiles(upsertRows);
      }
      const updatedProject = await db.updateProject(project.id, userId, {
        folders: Array.from(folderSet)
      });
      const allVersions = await db.listVersionsByProject(project.id, userId);
      const checkpoint = await db.createVersion({
        project_id: project.id,
        user_id: userId,
        label: `v1.${allVersions.length} Restored`,
        summary: `Restored from ${targetVersion.label}`,
        modified_files: Array.isArray(targetVersion.modified_files) ? targetVersion.modified_files : upsertRows.map((r) => r.path),
        files_snapshot: snapshotRaw
      });
      await db.logActivity({
        user_id: userId,
        project_id: project.id,
        action: "project.version_restored",
        resource_type: "project_version",
        resource_id: targetVersion.id,
        metadata: { restoredLabel: targetVersion.label }
      });
      return {
        project: await hydrateSingleProject(updatedProject, userId),
        restoredVersion: formatVersionDto(checkpoint)
      };
    },
    async getProjectSettings(projectId, userId) {
      const project = await requireOwnedProject(projectId, userId);
      const row = await db.getSettingsForProject(project.id, userId);
      return formatSettingsDto(row, project.id);
    },
    async updateProjectSettings(projectId, userId, body) {
      const project = await requireOwnedProject(projectId, userId);
      const current = formatSettingsDto(
        await db.getSettingsForProject(project.id, userId),
        project.id
      );
      const aiTemp = typeof body.aiTemperature === "number" && Number.isFinite(body.aiTemperature) ? Math.min(2, Math.max(0, body.aiTemperature)) : current.aiTemperature;
      const saved = await db.upsertSettings({
        project_id: project.id,
        user_id: userId,
        default_model_id: typeof body.defaultModelId === "string" && body.defaultModelId.trim() ? body.defaultModelId.trim().slice(0, 80) : current.defaultModelId,
        ai_temperature: aiTemp,
        custom_system_prompt: body.customSystemPrompt === null ? null : typeof body.customSystemPrompt === "string" ? body.customSystemPrompt.slice(0, 4e3) : current.customSystemPrompt,
        build_command: typeof body.buildCommand === "string" && body.buildCommand.trim() ? body.buildCommand.trim().slice(0, 200) : current.buildCommand,
        output_directory: typeof body.outputDirectory === "string" && body.outputDirectory.trim() ? body.outputDirectory.trim().slice(0, 120) : current.outputDirectory,
        editor_preferences: body.editorPreferences && typeof body.editorPreferences === "object" && !Array.isArray(body.editorPreferences) ? {
          ...current.editorPreferences,
          ...body.editorPreferences
        } : current.editorPreferences
      });
      return formatSettingsDto(saved, project.id);
    },
    async syncProjectMessages(projectId, userId, messagesInput) {
      const project = await requireOwnedProject(projectId, userId);
      if (!Array.isArray(messagesInput)) {
        throw httpError(400, "INVALID_MESSAGES", "messages must be an array.");
      }
      const trimmed = messagesInput.slice(-100);
      const inferProvider = (modelId) => {
        if (!modelId) return null;
        if (modelId.startsWith("gpt-")) return "openai";
        if (modelId.startsWith("claude-")) return "anthropic";
        return "gemini";
      };
      const baseMs = Date.now();
      const seenIds = /* @__PURE__ */ new Set();
      const formatted = trimmed.filter((m) => Boolean(m && typeof m === "object")).map((m, index) => {
        const role = m.role === "user" ? "user" : "assistant";
        const pending = m.pendingChanges && typeof m.pendingChanges === "object" && !Array.isArray(m.pendingChanges) ? m.pendingChanges : null;
        const pendingStatus = pending?.status;
        const status = m.error ? "failed" : pendingStatus === "applied" ? "applied" : pendingStatus === "rejected" ? "rejected" : "completed";
        const modelId = typeof m.modelId === "string" ? m.modelId.slice(0, 80) : null;
        const providerId = typeof m.providerId === "string" && m.providerId.trim() ? m.providerId.trim().slice(0, 40) : inferProvider(modelId);
        const candidateId = isValidUuid2(m.id) ? String(m.id).trim() : "";
        const id = candidateId && !seenIds.has(candidateId) ? candidateId : import_node_crypto11.default.randomUUID();
        seenIds.add(id);
        return {
          id,
          role,
          content: typeof m.content === "string" ? m.content.slice(0, 5e4) : "",
          provider_id: providerId,
          model_id: modelId,
          changed_files: Array.isArray(m.changedFiles) ? m.changedFiles.filter((f) => typeof f === "string").slice(0, 100) : [],
          pending_changes: pending,
          attachments: Array.isArray(m.attachments) ? m.attachments.slice(0, 10) : [],
          tokens_input: typeof m.tokensInput === "number" && Number.isFinite(m.tokensInput) ? Math.max(0, Math.floor(m.tokensInput)) : 0,
          tokens_output: typeof m.tokensOutput === "number" && Number.isFinite(m.tokensOutput) ? Math.max(0, Math.floor(m.tokensOutput)) : 0,
          credits_used: typeof m.creditsUsed === "number" && Number.isFinite(m.creditsUsed) ? Math.max(0, Math.floor(m.creditsUsed)) : 0,
          status,
          error_message: typeof m.error === "string" ? m.error.slice(0, 500) : null,
          error_code: typeof m.errorCode === "string" ? m.errorCode.slice(0, 80) : null,
          created_at: new Date(baseMs + index).toISOString()
        };
      });
      const saved = await db.replaceProjectMessages(project.id, userId, formatted);
      return saved.map(formatMessageDto);
    },
    async importLocalProjects(authUser, body) {
      if (!Array.isArray(body.projects) || body.projects.length === 0) {
        throw httpError(400, "INVALID_IMPORT_PAYLOAD", "Provide at least one local project to import.");
      }
      if (body.projects.length > 25) {
        throw httpError(400, "TOO_MANY_PROJECTS", "Cannot import more than 25 local projects at once.");
      }
      const profileRow = await db.ensureProfile({
        userId: authUser.userId,
        email: authUser.email,
        displayName: authUser.displayName
      });
      const currentPrefs = profileRow.ui_preferences && typeof profileRow.ui_preferences === "object" ? { ...profileRow.ui_preferences } : {};
      const importedMap = currentPrefs.importedLocalProjects && typeof currentPrefs.importedLocalProjects === "object" && !Array.isArray(currentPrefs.importedLocalProjects) ? { ...currentPrefs.importedLocalProjects } : {};
      const existingProjects = await db.listProjectsByUser(authUser.userId);
      const existingIds = new Set(existingProjects.map((p) => p.id));
      const importedProjects = [];
      const skippedLocalIds = [];
      const failedProjects = [];
      let currentCount = existingProjects.length;
      for (const item of body.projects) {
        const localId = typeof item.localId === "string" && item.localId.trim() ? item.localId.trim() : "";
        const name = typeof item.name === "string" && item.name.trim() ? item.name.trim().slice(0, 100) : "Imported Project";
        if (localId && importedMap[localId] && existingIds.has(importedMap[localId].projectId)) {
          skippedLocalIds.push(localId);
          continue;
        }
        try {
          await assertCanCreateProject(authUser.userId, currentCount);
        } catch (quotaErr) {
          failedProjects.push({
            localId: localId || name,
            name,
            error: quotaErr instanceof Error ? quotaErr.message : "Project quota exceeded."
          });
          continue;
        }
        try {
          const created = await this.createProject(authUser, {
            name,
            description: item.description,
            framework: item.framework,
            previewVariant: item.previewVariant,
            branch: item.branch,
            repoName: item.repoName,
            folders: item.folders,
            files: item.files
          });
          if (Array.isArray(item.versions) && item.versions.length > 0) {
            for (const ver of item.versions.slice(0, 20).reverse()) {
              if (!ver || typeof ver !== "object") continue;
              const snap = Array.isArray(ver.filesSnapshot) ? ver.filesSnapshot : [];
              await this.createProjectVersion(created.id, authUser.userId, {
                label: ver.label,
                summary: ver.summary,
                modifiedFiles: ver.modifiedFiles,
                files: snap.length > 0 ? snap : void 0
              });
            }
          }
          if (Array.isArray(item.messages) && item.messages.length > 0) {
            await this.syncProjectMessages(created.id, authUser.userId, item.messages);
          }
          const fullProject = await this.getProject(created.id, authUser.userId);
          importedProjects.push(fullProject);
          currentCount++;
          existingIds.add(created.id);
          if (localId) {
            importedMap[localId] = {
              projectId: created.id,
              importedAt: (/* @__PURE__ */ new Date()).toISOString()
            };
          }
        } catch (err) {
          failedProjects.push({
            localId: localId || name,
            name,
            error: err instanceof Error ? err.message : "Failed to import project."
          });
        }
      }
      if (importedProjects.length > 0) {
        currentPrefs.importedLocalProjects = importedMap;
        await db.updateProfile(authUser.userId, { ui_preferences: currentPrefs });
        await db.logActivity({
          user_id: authUser.userId,
          action: "projects.imported_local",
          resource_type: "project",
          metadata: {
            importedCount: importedProjects.length,
            skippedCount: skippedLocalIds.length
          }
        });
      }
      return {
        importedProjects,
        skippedLocalIds,
        failedProjects,
        importedLocalProjects: importedMap
      };
    }
  };
}

// server/services/platformOpsService.ts
var ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]{0,127}$/;
var DOMAIN_HOST_REGEX = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
var ALLOWED_API_PROVIDERS = /* @__PURE__ */ new Set([
  "vercel",
  "openai",
  "anthropic",
  "gemini",
  "cloudflare",
  "e2b",
  "daytona",
  "custom"
]);
var DISALLOWED_METADATA_KEYS = /* @__PURE__ */ new Set([
  "secret",
  "apikey",
  "api_key",
  "token",
  "accesstoken",
  "access_token",
  "password",
  "privatekey",
  "private_key",
  "authorization"
]);
function httpError2(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}
function throwIfSupabaseError2(error, context) {
  if (!error) return;
  if (error.code === "23505") {
    throw httpError2(409, "CONFLICT", `${context}: duplicate record.`);
  }
  throw httpError2(500, "DATABASE_ERROR", `${context}: ${error.message}`);
}
function requireSingleRow2(data, context) {
  if (!data) {
    throw httpError2(500, "DATABASE_ERROR", `${context}: empty response returned.`);
  }
  return data;
}
function validateEnvKey(raw) {
  if (typeof raw !== "string") {
    throw httpError2(400, "INVALID_ENV_KEY", "Environment variable key must be a string.");
  }
  const normalized = raw.trim().toUpperCase();
  if (!ENV_KEY_REGEX.test(normalized)) {
    throw httpError2(
      400,
      "INVALID_ENV_KEY",
      "Environment variable key must start with A-Z or _ and contain only A-Z, 0-9, and _."
    );
  }
  return normalized;
}
function validateEnvValue(raw) {
  if (typeof raw !== "string" || raw.length === 0) {
    throw httpError2(400, "INVALID_ENV_VALUE", "Environment variable value cannot be empty.");
  }
  if (raw.length > 16 * 1024) {
    throw httpError2(400, "INVALID_ENV_VALUE", "Environment variable value exceeds 16 KB limit.");
  }
  return raw;
}
function validateEnvEnvironment(raw) {
  if (raw === "Preview" || raw === "All" || raw === "Production") return raw;
  if (raw === void 0 || raw === null || raw === "") return "Production";
  throw httpError2(400, "INVALID_ENV_SCOPE", "Environment must be Production, Preview, or All.");
}
function validateDomainHostname(raw) {
  if (typeof raw !== "string") {
    throw httpError2(400, "INVALID_DOMAIN", "Domain name must be a string.");
  }
  const cleaned = raw.trim().toLowerCase().replace(/\.+$/, "");
  if (!cleaned || cleaned.includes("://") || cleaned.includes("/") || cleaned.includes(":") || cleaned.includes(" ") || cleaned === "localhost" || cleaned.endsWith(".local") || cleaned.endsWith(".internal") || /^\d+\.\d+\.\d+\.\d+$/.test(cleaned) || !DOMAIN_HOST_REGEX.test(cleaned)) {
    throw httpError2(
      400,
      "INVALID_DOMAIN",
      "Enter a valid public domain name (e.g., app.example.com) without protocol or path."
    );
  }
  return cleaned;
}
function sanitizePublicMetadata(raw) {
  if (raw === void 0 || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw httpError2(400, "INVALID_METADATA", "publicMetadata must be a JSON object.");
  }
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const cleanKey = k.trim();
    if (!cleanKey) continue;
    if (DISALLOWED_METADATA_KEYS.has(cleanKey.toLowerCase())) {
      throw httpError2(
        400,
        "UNSAFE_METADATA_KEY",
        `Metadata cannot include secret field "${cleanKey}". Pass credentials via the encrypted secret field.`
      );
    }
    if (typeof v === "string") {
      out[cleanKey] = v.slice(0, 500);
    } else if (typeof v === "number" || typeof v === "boolean" || v === null) {
      out[cleanKey] = v;
    }
  }
  return out;
}
function formatDurationLabel(durationMs) {
  if (typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs <= 0) {
    return "0.0s";
  }
  return `${(durationMs / 1e3).toFixed(1)}s`;
}
function mapVercelReadyState(readyState) {
  switch ((readyState || "").toUpperCase()) {
    case "READY":
      return "Live";
    case "ERROR":
      return "Failed";
    case "CANCELED":
      return "Canceled";
    case "BUILDING":
    case "INITIALIZING":
      return "Building";
    default:
      return "Queued";
  }
}
function formatAiHistoryDto(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    role: row.role,
    content: row.content,
    providerId: row.provider_id,
    modelId: row.model_id,
    changedFiles: Array.isArray(row.changed_files) ? row.changed_files : [],
    pendingChanges: row.pending_changes && typeof row.pending_changes === "object" ? row.pending_changes : null,
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    tokensInput: Number(row.tokens_input ?? 0),
    tokensOutput: Number(row.tokens_output ?? 0),
    creditsUsed: Number(row.credits_used ?? 0),
    status: row.status,
    errorMessage: row.error_message,
    errorCode: row.error_code,
    timestamp: row.created_at
  };
}
function formatDeploymentDto(row, projectName) {
  const provider = row.provider || "sandbox";
  return {
    id: row.id,
    projectId: row.project_id,
    projectName,
    environment: row.environment,
    branch: row.branch || "main",
    commitSha: row.commit_sha || "local",
    provider,
    externalDeploymentId: row.external_deployment_id,
    isSimulated: provider !== "vercel",
    status: row.status,
    duration: formatDurationLabel(row.duration_ms),
    durationMs: row.duration_ms,
    url: row.deploy_url || "",
    logs: Array.isArray(row.logs) ? row.logs : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    finishedAt: row.finished_at
  };
}
function formatEnvVarDto(row, projectName) {
  const hint = row.value_hint && !row.value_hint.startsWith("enc:v1:") ? row.value_hint : "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
  return {
    id: row.id,
    projectId: row.project_id,
    projectName,
    key: row.key,
    maskedValue: hint,
    hasValue: isEncryptedPayload(row.encrypted_value),
    environment: row.environment,
    isSecret: Boolean(row.is_secret),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function formatDomainDto(row, projectName) {
  const vr = row.verification_record && typeof row.verification_record === "object" ? row.verification_record : {};
  const vercelConfigured = Boolean(vr.vercelConfigured);
  const mode = vr.mode === "vercel" ? "vercel" : "local_record";
  const note = typeof vr.note === "string" ? String(vr.note) : vercelConfigured ? "Managed via Vercel Domains API." : "Saved locally in database. Configure Vercel credentials to verify DNS and provision TLS.";
  return {
    id: row.id,
    projectId: row.project_id,
    projectName,
    domain: row.domain,
    sslStatus: row.ssl_status,
    target: row.target,
    vercelConfigured,
    mode,
    verificationNote: note,
    verificationRecord: row.verification_record,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function formatApiConfigurationDto(row) {
  const hasSecret = Boolean(row.encrypted_secret && isEncryptedPayload(row.encrypted_secret));
  const last4 = row.key_last4 || null;
  return {
    id: row.id,
    projectId: row.project_id,
    provider: row.provider,
    configName: row.config_name,
    hasSecret,
    keyLast4: last4,
    maskedKey: hasSecret ? `\u2022\u2022\u2022\u2022\u2022\u2022${last4 || "****"}` : "",
    publicMetadata: row.public_metadata && typeof row.public_metadata === "object" ? row.public_metadata : {},
    isActive: Boolean(row.is_active),
    lastVerifiedAt: row.last_verified_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}
function createSupabasePlatformOpsDbAdapter() {
  const client = () => getSupabaseAdminClient();
  return {
    async getProjectById(projectId) {
      const { data, error } = await client().from("projects").select("*").eq("id", projectId).maybeSingle();
      throwIfSupabaseError2(error, "Failed to load project");
      return data ?? null;
    },
    async listProjectsByUser(userId) {
      const { data, error } = await client().from("projects").select("*").eq("user_id", userId).returns();
      throwIfSupabaseError2(error, "Failed to list projects");
      return data ?? [];
    },
    async updateProjectStatus(projectId, userId, status) {
      const { error } = await client().from("projects").update({ status, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", projectId).eq("user_id", userId);
      throwIfSupabaseError2(error, "Failed to update project status");
    },
    async listFilesByProject(projectId, userId) {
      const { data, error } = await client().from("project_files").select("*").eq("project_id", projectId).eq("user_id", userId).returns();
      throwIfSupabaseError2(error, "Failed to load project files");
      return data ?? [];
    },
    async listAiHistoryByProject(projectId, userId) {
      const { data, error } = await client().from("ai_generation_history").select("*").eq("project_id", projectId).eq("user_id", userId).order("created_at", { ascending: true }).returns();
      throwIfSupabaseError2(error, "Failed to load AI generation history");
      return data ?? [];
    },
    async getAiHistoryById(messageId) {
      const { data, error } = await client().from("ai_generation_history").select("*").eq("id", messageId).maybeSingle();
      throwIfSupabaseError2(error, "Failed to load AI message");
      return data ?? null;
    },
    async insertAiHistory(input) {
      const { data, error } = await client().from("ai_generation_history").insert(input).select("*").single();
      throwIfSupabaseError2(error, "Failed to persist AI history turn");
      return requireSingleRow2(data, "Failed to persist AI history turn");
    },
    async updateAiHistory(messageId, userId, patch) {
      const { data, error } = await client().from("ai_generation_history").update(patch).eq("id", messageId).eq("user_id", userId).select("*").single();
      throwIfSupabaseError2(error, "Failed to update AI message status");
      return requireSingleRow2(data, "Failed to update AI message status");
    },
    async listDeploymentsByUser(userId, projectId) {
      let query = client().from("deployments").select("*").eq("user_id", userId);
      if (projectId) {
        query = query.eq("project_id", projectId);
      }
      const { data, error } = await query.order("created_at", { ascending: false }).returns();
      throwIfSupabaseError2(error, "Failed to load deployments");
      return data ?? [];
    },
    async getDeploymentById(deploymentId) {
      const { data, error } = await client().from("deployments").select("*").eq("id", deploymentId).maybeSingle();
      throwIfSupabaseError2(error, "Failed to load deployment");
      return data ?? null;
    },
    async insertDeployment(input) {
      const { data, error } = await client().from("deployments").insert(input).select("*").single();
      throwIfSupabaseError2(error, "Failed to record deployment");
      return requireSingleRow2(data, "Failed to record deployment");
    },
    async updateDeployment(deploymentId, userId, patch) {
      const { data, error } = await client().from("deployments").update({ ...patch, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", deploymentId).eq("user_id", userId).select("*").single();
      throwIfSupabaseError2(error, "Failed to update deployment");
      return requireSingleRow2(data, "Failed to update deployment");
    },
    async listEnvVarsByUser(userId, projectId) {
      let query = client().from("project_env_vars").select("*").eq("user_id", userId);
      if (projectId) {
        query = query.eq("project_id", projectId);
      }
      const { data, error } = await query.order("updated_at", { ascending: false }).returns();
      throwIfSupabaseError2(error, "Failed to load environment variables");
      return data ?? [];
    },
    async getEnvVarById(envVarId) {
      const { data, error } = await client().from("project_env_vars").select("*").eq("id", envVarId).maybeSingle();
      throwIfSupabaseError2(error, "Failed to load environment variable");
      return data ?? null;
    },
    async upsertEnvVar(input) {
      const { data, error } = await client().from("project_env_vars").upsert(input, { onConflict: "project_id,key,environment" }).select("*").single();
      throwIfSupabaseError2(error, "Failed to save environment variable");
      return requireSingleRow2(data, "Failed to save environment variable");
    },
    async updateEnvVar(envVarId, userId, patch) {
      const { data, error } = await client().from("project_env_vars").update({ ...patch, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", envVarId).eq("user_id", userId).select("*").single();
      throwIfSupabaseError2(error, "Failed to update environment variable");
      return requireSingleRow2(data, "Failed to update environment variable");
    },
    async deleteEnvVar(envVarId, userId) {
      const { data, error } = await client().from("project_env_vars").delete().eq("id", envVarId).eq("user_id", userId).select("id");
      throwIfSupabaseError2(error, "Failed to delete environment variable");
      return Array.isArray(data) && data.length > 0;
    },
    async listDomainsByUser(userId, projectId) {
      let query = client().from("project_domains").select("*").eq("user_id", userId);
      if (projectId) {
        query = query.eq("project_id", projectId);
      }
      const { data, error } = await query.order("created_at", { ascending: false }).returns();
      throwIfSupabaseError2(error, "Failed to load project domains");
      return data ?? [];
    },
    async getDomainById(domainId) {
      const { data, error } = await client().from("project_domains").select("*").eq("id", domainId).maybeSingle();
      throwIfSupabaseError2(error, "Failed to load domain");
      return data ?? null;
    },
    async getDomainByName(domain) {
      const { data, error } = await client().from("project_domains").select("*").eq("domain", domain).maybeSingle();
      throwIfSupabaseError2(error, "Failed to check domain availability");
      return data ?? null;
    },
    async insertDomain(input) {
      const { data, error } = await client().from("project_domains").insert(input).select("*").single();
      throwIfSupabaseError2(error, "Failed to add domain");
      return requireSingleRow2(data, "Failed to add domain");
    },
    async updateDomain(domainId, userId, patch) {
      const { data, error } = await client().from("project_domains").update({ ...patch, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", domainId).eq("user_id", userId).select("*").single();
      throwIfSupabaseError2(error, "Failed to update domain");
      return requireSingleRow2(data, "Failed to update domain");
    },
    async deleteDomain(domainId, userId) {
      const { data, error } = await client().from("project_domains").delete().eq("id", domainId).eq("user_id", userId).select("id");
      throwIfSupabaseError2(error, "Failed to delete domain");
      return Array.isArray(data) && data.length > 0;
    },
    async listApiConfigurationsByUser(userId, projectId) {
      let query = client().from("api_configurations").select("*").eq("user_id", userId);
      if (projectId) {
        query = query.eq("project_id", projectId);
      }
      const { data, error } = await query.order("updated_at", { ascending: false }).returns();
      throwIfSupabaseError2(error, "Failed to load API configurations");
      return data ?? [];
    },
    async getApiConfigurationById(configId) {
      const { data, error } = await client().from("api_configurations").select("*").eq("id", configId).maybeSingle();
      throwIfSupabaseError2(error, "Failed to load API configuration");
      return data ?? null;
    },
    async findApiConfigurationByKey({ userId, projectId, provider, configName }) {
      let query = client().from("api_configurations").select("*").eq("user_id", userId).eq("provider", provider).eq("config_name", configName);
      query = projectId === null ? query.is("project_id", null) : query.eq("project_id", projectId);
      const { data, error } = await query.maybeSingle();
      throwIfSupabaseError2(error, "Failed to check existing API configuration");
      return data ?? null;
    },
    async insertApiConfiguration(input) {
      const { data, error } = await client().from("api_configurations").insert(input).select("*").single();
      throwIfSupabaseError2(error, "Failed to save API configuration");
      return requireSingleRow2(data, "Failed to save API configuration");
    },
    async updateApiConfiguration(configId, userId, patch) {
      const { data, error } = await client().from("api_configurations").update({ ...patch, updated_at: (/* @__PURE__ */ new Date()).toISOString() }).eq("id", configId).eq("user_id", userId).select("*").single();
      throwIfSupabaseError2(error, "Failed to update API configuration");
      return requireSingleRow2(data, "Failed to update API configuration");
    },
    async deleteApiConfiguration(configId, userId) {
      const { data, error } = await client().from("api_configurations").delete().eq("id", configId).eq("user_id", userId).select("id");
      throwIfSupabaseError2(error, "Failed to delete API configuration");
      return Array.isArray(data) && data.length > 0;
    },
    async insertActivityLog(input) {
      const { data, error } = await client().from("user_activity_logs").insert({
        user_id: input.user_id,
        project_id: input.project_id ?? null,
        action: input.action,
        resource_type: input.resource_type,
        resource_id: input.resource_id ?? null,
        severity: input.severity ?? "info",
        ip_address: input.ip_address ?? null,
        user_agent: input.user_agent ?? null,
        metadata: input.metadata ?? {}
      }).select("*").single();
      throwIfSupabaseError2(error, "Failed to insert activity log");
      return requireSingleRow2(data, "Failed to insert activity log");
    },
    async listActivityLogsByUser(userId, filters) {
      let query = client().from("user_activity_logs").select("*").eq("user_id", userId);
      if (filters?.projectId) {
        query = query.eq("project_id", filters.projectId);
      }
      if (filters?.severity) {
        query = query.eq("severity", filters.severity);
      }
      const limit = Math.min(200, Math.max(1, filters?.limit ?? 50));
      const { data, error } = await query.order("created_at", { ascending: false }).limit(limit).returns();
      throwIfSupabaseError2(error, "Failed to load activity logs");
      return data ?? [];
    }
  };
}
function createPlatformOpsService(customAdapter, customFetch) {
  const db = customAdapter ?? createSupabasePlatformOpsDbAdapter();
  const fetchImpl = customFetch ?? fetch;
  async function logEvent(input) {
    try {
      await db.insertActivityLog({
        user_id: input.userId,
        project_id: input.projectId ?? null,
        action: input.action,
        resource_type: input.resourceType,
        resource_id: input.resourceId ?? null,
        severity: input.severity ?? "info",
        ip_address: input.ipAddress ?? null,
        user_agent: input.userAgent ?? null,
        metadata: input.metadata ?? {}
      });
    } catch {
    }
  }
  async function requireOwnedProject(projectIdRaw, userId, auditContext) {
    const projectId = assertValidUuid(projectIdRaw, "projectId");
    const project = await db.getProjectById(projectId);
    if (!project) {
      throw httpError2(404, "PROJECT_NOT_FOUND", "Project not found.");
    }
    if (project.user_id !== userId) {
      await logEvent({
        userId,
        projectId: project.id,
        action: "security.forbidden_project_access",
        resourceType: "project",
        resourceId: project.id,
        severity: "warning",
        ipAddress: auditContext?.ipAddress,
        userAgent: auditContext?.userAgent,
        metadata: { attemptedProjectId: project.id }
      });
      throw httpError2(
        403,
        "PROJECT_FORBIDDEN",
        "Forbidden: you do not have permission to access this project."
      );
    }
    return project;
  }
  async function resolveProjectNameMap(userId) {
    const projects = await db.listProjectsByUser(userId);
    return new Map(projects.map((p) => [p.id, p.name]));
  }
  async function resolveVercelCredentials(userId, projectId) {
    let configs = [];
    try {
      configs = await db.listApiConfigurationsByUser(userId);
    } catch {
      configs = [];
    }
    const activeVercel = configs.find(
      (c) => c.provider === "vercel" && c.is_active && c.encrypted_secret && projectId && c.project_id === projectId
    ) ?? configs.find(
      (c) => c.provider === "vercel" && c.is_active && c.encrypted_secret && c.project_id === null
    ) ?? configs.find((c) => c.provider === "vercel" && c.is_active && c.encrypted_secret);
    if (activeVercel?.encrypted_secret) {
      const meta = activeVercel.public_metadata ?? {};
      const decryptedToken = decryptSecret(activeVercel.encrypted_secret, `api_key:${userId}:vercel`);
      return {
        token: decryptedToken,
        source: "user_config",
        projectId: typeof meta.vercelProjectId === "string" && meta.vercelProjectId.trim() ? meta.vercelProjectId.trim() : process.env.VERCEL_PROJECT_ID?.trim() || null,
        teamId: typeof meta.teamId === "string" && meta.teamId.trim() ? meta.teamId.trim() : process.env.VERCEL_TEAM_ID?.trim() || null
      };
    }
    const envToken = process.env.VERCEL_TOKEN?.trim() || "";
    if (envToken) {
      return {
        token: envToken,
        source: "server_env",
        projectId: process.env.VERCEL_PROJECT_ID?.trim() || null,
        teamId: process.env.VERCEL_TEAM_ID?.trim() || null
      };
    }
    return {
      token: null,
      source: "none",
      projectId: process.env.VERCEL_PROJECT_ID?.trim() || null,
      teamId: process.env.VERCEL_TEAM_ID?.trim() || null
    };
  }
  return {
    logEvent,
    // --- 1. AI Generation History ---
    async listAiHistory(projectIdRaw, userId) {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const rows = await db.listAiHistoryByProject(project.id, userId);
      return rows.map(formatAiHistoryDto);
    },
    async verifyAiChatProjectAccess(projectIdRaw, userId) {
      return requireOwnedProject(projectIdRaw, userId);
    },
    async recordAiChatTurn(params) {
      const project = await requireOwnedProject(params.projectId, params.userId);
      const userRow = await db.insertAiHistory({
        project_id: project.id,
        user_id: params.userId,
        role: "user",
        content: params.prompt.slice(0, 5e4),
        provider_id: params.providerId,
        model_id: params.modelId,
        changed_files: [],
        pending_changes: null,
        attachments: [],
        tokens_input: Math.max(0, Math.floor(params.tokensInput ?? 0)),
        tokens_output: 0,
        credits_used: 0,
        status: "completed",
        error_message: null,
        error_code: null
      });
      const failed = Boolean(params.errorMessage);
      const assistantRow = await db.insertAiHistory({
        project_id: project.id,
        user_id: params.userId,
        role: "assistant",
        content: (params.responseContent ?? "").slice(0, 5e4),
        provider_id: params.providerId,
        model_id: params.modelId,
        changed_files: Array.isArray(params.changedFiles) ? params.changedFiles.slice(0, 100) : [],
        pending_changes: params.pendingChanges ?? null,
        attachments: [],
        tokens_input: Math.max(0, Math.floor(params.tokensInput ?? 0)),
        tokens_output: Math.max(0, Math.floor(params.tokensOutput ?? 0)),
        credits_used: Math.max(0, Math.floor(params.creditsUsed ?? 0)),
        status: failed ? "failed" : "completed",
        error_message: params.errorMessage ? params.errorMessage.slice(0, 500) : null,
        error_code: params.errorCode ? params.errorCode.slice(0, 80) : null
      });
      await logEvent({
        userId: params.userId,
        projectId: project.id,
        action: failed ? "ai.generation_failed" : "ai.generation_completed",
        resourceType: "ai_generation",
        resourceId: assistantRow.id,
        severity: failed ? "warning" : "info",
        metadata: {
          providerId: params.providerId,
          modelId: params.modelId,
          tokensOutput: assistantRow.tokens_output,
          creditsUsed: assistantRow.credits_used,
          errorCode: params.errorCode ?? null
        }
      });
      return {
        userMessage: formatAiHistoryDto(userRow),
        assistantMessage: formatAiHistoryDto(assistantRow)
      };
    },
    async updateAiMessageStatus(projectIdRaw, messageIdRaw, userId, body) {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const messageId = assertValidUuid(messageIdRaw, "messageId");
      if (body.status !== "applied" && body.status !== "rejected") {
        throw httpError2(400, "INVALID_AI_STATUS", 'status must be "applied" or "rejected".');
      }
      const existing = await db.getAiHistoryById(messageId);
      if (!existing || existing.project_id !== project.id) {
        throw httpError2(404, "AI_MESSAGE_NOT_FOUND", "AI history entry not found for this project.");
      }
      if (existing.user_id !== userId) {
        throw httpError2(403, "FORBIDDEN", "Forbidden: you do not own this AI history record.");
      }
      const nextPending = existing.pending_changes && typeof existing.pending_changes === "object" ? { ...existing.pending_changes, status: body.status } : null;
      const nextChangedFiles = Array.isArray(body.changedFiles) ? body.changedFiles.filter((f) => typeof f === "string").slice(0, 100) : existing.changed_files ?? [];
      const updated = await db.updateAiHistory(existing.id, userId, {
        status: body.status,
        pending_changes: nextPending,
        changed_files: nextChangedFiles
      });
      await logEvent({
        userId,
        projectId: project.id,
        action: body.status === "applied" ? "ai.changes_applied" : "ai.changes_rejected",
        resourceType: "ai_generation",
        resourceId: existing.id,
        severity: "info",
        metadata: { changedFilesCount: nextChangedFiles.length }
      });
      return formatAiHistoryDto(updated);
    },
    // --- 2. Deployment History & Vercel Integration ---
    async getVercelIntegrationStatus(userId, projectId) {
      const creds = await resolveVercelCredentials(userId, projectId);
      return {
        configured: Boolean(creds.token),
        source: creds.source,
        projectId: creds.projectId,
        teamId: creds.teamId
      };
    },
    async listDeployments(userId, projectIdRaw) {
      let filterProjectId;
      if (projectIdRaw) {
        const owned = await requireOwnedProject(projectIdRaw, userId);
        filterProjectId = owned.id;
      }
      const [rows, projectNames] = await Promise.all([
        db.listDeploymentsByUser(userId, filterProjectId),
        resolveProjectNameMap(userId)
      ]);
      return rows.map(
        (row) => formatDeploymentDto(row, projectNames.get(row.project_id) ?? "Workspace Project")
      );
    },
    async getDeployment(deploymentIdRaw, userId) {
      const deploymentId = assertValidUuid(deploymentIdRaw, "deploymentId");
      const row = await db.getDeploymentById(deploymentId);
      if (!row) {
        throw httpError2(404, "DEPLOYMENT_NOT_FOUND", "Deployment record not found.");
      }
      if (row.user_id !== userId) {
        await logEvent({
          userId,
          projectId: row.project_id,
          action: "security.forbidden_deployment_access",
          resourceType: "deployment",
          resourceId: row.id,
          severity: "warning"
        });
        throw httpError2(403, "DEPLOYMENT_FORBIDDEN", "Forbidden: you do not own this deployment.");
      }
      const project = await db.getProjectById(row.project_id);
      return formatDeploymentDto(row, project?.name ?? "Workspace Project");
    },
    async createDeployment(userId, body) {
      const project = await requireOwnedProject(
        typeof body.projectId === "string" ? body.projectId : "",
        userId
      );
      const environment = body.environment === "Production" ? "Production" : "Preview";
      const branch = typeof body.branch === "string" && body.branch.trim() ? body.branch.trim().slice(0, 80) : project.branch || "main";
      const mode = body.mode === "vercel" ? "vercel" : "sandbox";
      const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(11, 19);
      if (mode === "vercel") {
        const creds = await resolveVercelCredentials(userId, project.id);
        if (!creds.token) {
          throw httpError2(
            503,
            "VERCEL_NOT_CONFIGURED",
            "Vercel deployment token is not configured. Add a Vercel token in Settings > API Vault or configure VERCEL_TOKEN on the server."
          );
        }
        await assertAndRecordDeployment(userId);
        const files2 = await db.listFilesByProject(project.id, userId);
        if (files2.length === 0) {
          throw httpError2(400, "EMPTY_PROJECT", "Cannot deploy a project with zero files.");
        }
        const startMs = Date.now();
        const vercelName = (typeof body.vercelProjectName === "string" && body.vercelProjectName.trim() ? body.vercelProjectName.trim() : project.slug || project.name).toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^-+|-+$/g, "").slice(0, 52) || "projectforge-app";
        const queryParams = creds.teamId ? `?teamId=${encodeURIComponent(creds.teamId)}` : "";
        const endpoint = `https://api.vercel.com/v13/deployments${queryParams}`;
        const response = await fetchImpl(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${creds.token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            name: vercelName,
            ...creds.projectId ? { project: creds.projectId } : {},
            target: environment === "Production" ? "production" : void 0,
            files: files2.map((f) => ({ file: f.path, data: f.content })),
            projectSettings: {
              framework: project.framework === "Next.js App" ? "nextjs" : project.framework === "Node.js" || project.framework === "Full-Stack API" ? null : "vite"
            }
          })
        });
        const payload = await response.json().catch(() => ({}));
        const durationMs = Date.now() - startMs;
        if (!response.ok || !payload.id) {
          const errMessage = payload.error?.message || `Vercel API rejected deployment (${response.status}).`;
          await db.insertDeployment({
            project_id: project.id,
            user_id: userId,
            environment,
            branch,
            commit_sha: null,
            provider: "vercel",
            external_deployment_id: payload.id ?? null,
            status: "Failed",
            duration_ms: durationMs,
            deploy_url: null,
            logs: [
              `[${stamp}] Triggered live Vercel ${environment} deployment (${vercelName})`,
              `[${stamp}] ERROR: ${errMessage}`
            ],
            finished_at: (/* @__PURE__ */ new Date()).toISOString()
          });
          await logEvent({
            userId,
            projectId: project.id,
            action: "deployment.vercel_failed",
            resourceType: "deployment",
            severity: "warning",
            metadata: { environment, error: errMessage }
          });
          throw httpError2(502, "VERCEL_API_ERROR", errMessage);
        }
        const mappedStatus = mapVercelReadyState(payload.readyState);
        const deployUrl = payload.url ? payload.url.startsWith("http") ? payload.url : `https://${payload.url}` : "";
        const isTerminal = mappedStatus === "Live" || mappedStatus === "Failed" || mappedStatus === "Canceled";
        const saved2 = await db.insertDeployment({
          project_id: project.id,
          user_id: userId,
          environment,
          branch,
          commit_sha: payload.id.slice(0, 9),
          provider: "vercel",
          external_deployment_id: payload.id,
          status: mappedStatus,
          duration_ms: durationMs,
          deploy_url: deployUrl || null,
          logs: [
            `[${stamp}] Submitted ${files2.length} workspace file(s) to Vercel (${vercelName})`,
            `[${stamp}] Vercel Deployment ID: ${payload.id}`,
            `[${stamp}] Initial state: ${payload.readyState || "QUEUED"}`,
            ...deployUrl ? [`[${stamp}] Assigned deployment URL: ${deployUrl}`] : []
          ],
          finished_at: isTerminal ? (/* @__PURE__ */ new Date()).toISOString() : null
        });
        await db.updateProjectStatus(
          project.id,
          userId,
          mappedStatus === "Live" ? "Deployed" : "Building"
        );
        await logEvent({
          userId,
          projectId: project.id,
          action: "deployment.vercel_triggered",
          resourceType: "deployment",
          resourceId: saved2.id,
          severity: "info",
          metadata: {
            environment,
            branch,
            externalDeploymentId: payload.id,
            status: mappedStatus
          }
        });
        return formatDeploymentDto(saved2, project.name);
      }
      await assertAndRecordDeployment(userId);
      const files = await db.listFilesByProject(project.id, userId);
      const commitSha = import_node_crypto12.default.randomBytes(4).toString("hex").slice(0, 7);
      const saved = await db.insertDeployment({
        project_id: project.id,
        user_id: userId,
        environment,
        branch,
        commit_sha: commitSha,
        provider: "sandbox",
        external_deployment_id: null,
        status: "Queued",
        duration_ms: 0,
        deploy_url: project.preview_url || null,
        logs: [
          `[${stamp}] Staged ${environment.toLowerCase()} sandbox manifest for ${project.name}`,
          `[${stamp}] Verified ${files.length} workspace file(s) on branch ${branch} (${commitSha})`,
          `[${stamp}] Sandbox manifest only \u2014 not deployed to a live host. Add a Vercel token in Settings > API Vault to deploy live.`
        ],
        finished_at: null
      });
      await logEvent({
        userId,
        projectId: project.id,
        action: "deployment.sandbox_queued",
        resourceType: "deployment",
        resourceId: saved.id,
        severity: "info",
        metadata: { environment, branch, fileCount: files.length }
      });
      return formatDeploymentDto(saved, project.name);
    },
    async syncDeploymentStatus(deploymentIdRaw, userId) {
      const deploymentId = assertValidUuid(deploymentIdRaw, "deploymentId");
      const existing = await db.getDeploymentById(deploymentId);
      if (!existing) {
        throw httpError2(404, "DEPLOYMENT_NOT_FOUND", "Deployment record not found.");
      }
      if (existing.user_id !== userId) {
        throw httpError2(403, "DEPLOYMENT_FORBIDDEN", "Forbidden: you do not own this deployment.");
      }
      if (existing.provider !== "vercel" || !existing.external_deployment_id) {
        throw httpError2(
          400,
          "DEPLOYMENT_NOT_SYNCABLE",
          "Only Vercel deployments with an external deployment ID can be synced."
        );
      }
      const creds = await resolveVercelCredentials(userId, existing.project_id);
      if (!creds.token) {
        throw httpError2(
          503,
          "VERCEL_NOT_CONFIGURED",
          "Vercel token is required to sync deployment status."
        );
      }
      const queryParams = creds.teamId ? `?teamId=${encodeURIComponent(creds.teamId)}` : "";
      const response = await fetchImpl(
        `https://api.vercel.com/v13/deployments/${encodeURIComponent(existing.external_deployment_id)}${queryParams}`,
        {
          headers: { Authorization: `Bearer ${creds.token}` }
        }
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw httpError2(
          502,
          "VERCEL_API_ERROR",
          payload.error?.message || `Failed to query Vercel deployment (${response.status}).`
        );
      }
      const nextStatus = mapVercelReadyState(payload.readyState);
      const nextUrl = payload.url ? payload.url.startsWith("http") ? payload.url : `https://${payload.url}` : existing.deploy_url;
      const durationMs = typeof payload.ready === "number" && typeof payload.createdAt === "number" ? Math.max(0, payload.ready - payload.createdAt) : existing.duration_ms;
      const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(11, 19);
      const nextLogs = [
        ...Array.isArray(existing.logs) ? existing.logs : [],
        `[${stamp}] Synced Vercel status: ${payload.readyState || nextStatus}`
      ];
      const isTerminal = nextStatus === "Live" || nextStatus === "Failed" || nextStatus === "Canceled";
      const updated = await db.updateDeployment(existing.id, userId, {
        status: nextStatus,
        deploy_url: nextUrl,
        duration_ms: durationMs,
        logs: nextLogs.slice(-100),
        finished_at: isTerminal ? existing.finished_at ?? (/* @__PURE__ */ new Date()).toISOString() : null
      });
      if (nextStatus === "Live") {
        await db.updateProjectStatus(existing.project_id, userId, "Deployed");
      }
      await logEvent({
        userId,
        projectId: existing.project_id,
        action: "deployment.status_synced",
        resourceType: "deployment",
        resourceId: existing.id,
        metadata: { status: nextStatus }
      });
      const project = await db.getProjectById(existing.project_id);
      return formatDeploymentDto(updated, project?.name ?? "Workspace Project");
    },
    // --- 3. Encrypted Environment Variables ---
    async listEnvVars(userId, projectIdRaw) {
      let filterProjectId;
      if (projectIdRaw) {
        const owned = await requireOwnedProject(projectIdRaw, userId);
        filterProjectId = owned.id;
      }
      const [rows, projectNames] = await Promise.all([
        db.listEnvVarsByUser(userId, filterProjectId),
        resolveProjectNameMap(userId)
      ]);
      return rows.map((r) => formatEnvVarDto(r, projectNames.get(r.project_id) ?? "Workspace Project"));
    },
    async upsertEnvVar(projectIdRaw, userId, body) {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const key = validateEnvKey(body.key);
      const plaintext = validateEnvValue(body.value);
      const environment = validateEnvEnvironment(body.environment);
      const isSecret = body.isSecret === void 0 ? true : Boolean(body.isSecret);
      const aad = `env_var:${userId}:${project.id}`;
      const encryptedValue = encryptSecret(plaintext, aad);
      const valueHint = maskSecret(plaintext) || "\u2022\u2022\u2022\u2022\u2022\u2022";
      const saved = await db.upsertEnvVar({
        project_id: project.id,
        user_id: userId,
        key,
        encrypted_value: encryptedValue,
        value_hint: valueHint,
        environment,
        is_secret: isSecret
      });
      await logEvent({
        userId,
        projectId: project.id,
        action: "env_var.saved",
        resourceType: "project_env_var",
        resourceId: saved.id,
        metadata: { key, environment, isSecret }
      });
      return formatEnvVarDto(saved, project.name);
    },
    async updateEnvVar(projectIdRaw, envVarIdRaw, userId, body) {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const envVarId = assertValidUuid(envVarIdRaw, "envVarId");
      const existing = await db.getEnvVarById(envVarId);
      if (!existing || existing.project_id !== project.id) {
        throw httpError2(404, "ENV_VAR_NOT_FOUND", "Environment variable not found.");
      }
      if (existing.user_id !== userId) {
        throw httpError2(403, "FORBIDDEN", "Forbidden: you do not own this environment variable.");
      }
      const patch = {};
      if (body.value !== void 0 && body.value !== "") {
        const plaintext = validateEnvValue(body.value);
        const aad = `env_var:${userId}:${project.id}`;
        patch.encrypted_value = encryptSecret(plaintext, aad);
        patch.value_hint = maskSecret(plaintext) || "\u2022\u2022\u2022\u2022\u2022\u2022";
      }
      if (body.environment !== void 0) {
        patch.environment = validateEnvEnvironment(body.environment);
      }
      if (body.isSecret !== void 0) {
        patch.is_secret = Boolean(body.isSecret);
      }
      if (Object.keys(patch).length === 0) {
        throw httpError2(400, "EMPTY_UPDATE", "Provide a new value, environment, or isSecret flag.");
      }
      const updated = await db.updateEnvVar(existing.id, userId, patch);
      await logEvent({
        userId,
        projectId: project.id,
        action: "env_var.updated",
        resourceType: "project_env_var",
        resourceId: existing.id,
        metadata: {
          key: existing.key,
          environment: updated.environment,
          rotatedSecret: Boolean(patch.encrypted_value)
        }
      });
      return formatEnvVarDto(updated, project.name);
    },
    async deleteEnvVar(projectIdRaw, envVarIdRaw, userId) {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const envVarId = assertValidUuid(envVarIdRaw, "envVarId");
      const existing = await db.getEnvVarById(envVarId);
      if (!existing || existing.project_id !== project.id) {
        throw httpError2(404, "ENV_VAR_NOT_FOUND", "Environment variable not found.");
      }
      if (existing.user_id !== userId) {
        throw httpError2(403, "FORBIDDEN", "Forbidden: you do not own this environment variable.");
      }
      await db.deleteEnvVar(existing.id, userId);
      await logEvent({
        userId,
        projectId: project.id,
        action: "env_var.deleted",
        resourceType: "project_env_var",
        resourceId: existing.id,
        metadata: { key: existing.key, environment: existing.environment }
      });
      return { ok: true, deletedId: existing.id };
    },
    // --- 4. Custom Domains ---
    async listDomains(userId, projectIdRaw) {
      let filterProjectId;
      if (projectIdRaw) {
        const owned = await requireOwnedProject(projectIdRaw, userId);
        filterProjectId = owned.id;
      }
      const [rows, projectNames] = await Promise.all([
        db.listDomainsByUser(userId, filterProjectId),
        resolveProjectNameMap(userId)
      ]);
      return rows.map((r) => formatDomainDto(r, projectNames.get(r.project_id) ?? "Workspace Project"));
    },
    async addDomain(projectIdRaw, userId, body) {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const cleanDomain = validateDomainHostname(body.domain);
      const existing = await db.getDomainByName(cleanDomain);
      if (existing) {
        throw httpError2(409, "DOMAIN_CONFLICT", `Domain "${cleanDomain}" is already registered.`);
      }
      const target = typeof body.target === "string" && body.target.trim() ? body.target.trim().slice(0, 253) : "cname.vercel-dns.com";
      const configureWithVercel = Boolean(body.configureWithVercel);
      let sslStatus = "Pending DNS";
      let verificationRecord = {
        mode: "local_record",
        vercelConfigured: false,
        note: "Saved locally in Supabase. DNS routing and TLS certificates are not provisioned until Vercel integration is configured.",
        recommendedCname: target
      };
      if (configureWithVercel) {
        const creds = await resolveVercelCredentials(userId, project.id);
        if (!creds.token || !creds.projectId) {
          throw httpError2(
            503,
            "VERCEL_NOT_CONFIGURED",
            "Both a Vercel token and a Vercel Project ID (vercelProjectId metadata or VERCEL_PROJECT_ID) are required to attach a domain to Vercel."
          );
        }
        const queryParams = creds.teamId ? `?teamId=${encodeURIComponent(creds.teamId)}` : "";
        const response = await fetchImpl(
          `https://api.vercel.com/v10/projects/${encodeURIComponent(creds.projectId)}/domains${queryParams}`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${creds.token}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ name: cleanDomain })
          }
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw httpError2(
            502,
            "VERCEL_API_ERROR",
            payload.error?.message || `Vercel rejected domain attachment (${response.status}).`
          );
        }
        sslStatus = payload.verified ? "Verified" : "Pending DNS";
        verificationRecord = {
          mode: "vercel",
          vercelConfigured: true,
          vercelProjectId: creds.projectId,
          verified: Boolean(payload.verified),
          verification: Array.isArray(payload.verification) ? payload.verification : [],
          note: payload.verified ? "Verified and TLS-provisioned on Vercel." : "Registered on Vercel; complete DNS TXT/CNAME records to issue TLS."
        };
      }
      const saved = await db.insertDomain({
        project_id: project.id,
        user_id: userId,
        domain: cleanDomain,
        ssl_status: sslStatus,
        target,
        verification_record: verificationRecord
      });
      await logEvent({
        userId,
        projectId: project.id,
        action: "domain.added",
        resourceType: "project_domain",
        resourceId: saved.id,
        metadata: { domain: cleanDomain, sslStatus, configureWithVercel }
      });
      return formatDomainDto(saved, project.name);
    },
    async verifyDomain(projectIdRaw, domainIdRaw, userId) {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const domainId = assertValidUuid(domainIdRaw, "domainId");
      const existing = await db.getDomainById(domainId);
      if (!existing || existing.project_id !== project.id) {
        throw httpError2(404, "DOMAIN_NOT_FOUND", "Domain record not found.");
      }
      if (existing.user_id !== userId) {
        throw httpError2(403, "FORBIDDEN", "Forbidden: you do not own this domain.");
      }
      const creds = await resolveVercelCredentials(userId, project.id);
      const storedVercelProjectId = existing.verification_record && typeof existing.verification_record.vercelProjectId === "string" ? String(existing.verification_record.vercelProjectId) : null;
      const targetProjectId = storedVercelProjectId || creds.projectId;
      if (!creds.token || !targetProjectId) {
        const updated2 = await db.updateDomain(existing.id, userId, {
          ssl_status: "Pending DNS",
          verification_record: {
            ...existing.verification_record ?? {},
            mode: "local_record",
            vercelConfigured: false,
            checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
            note: "Local domain record only. Configure a Vercel token and Vercel Project ID to run live DNS/TLS verification."
          }
        });
        await logEvent({
          userId,
          projectId: project.id,
          action: "domain.verification_checked_local",
          resourceType: "project_domain",
          resourceId: existing.id,
          metadata: { domain: existing.domain, vercelConfigured: false }
        });
        return formatDomainDto(updated2, project.name);
      }
      const queryParams = creds.teamId ? `?teamId=${encodeURIComponent(creds.teamId)}` : "";
      const response = await fetchImpl(
        `https://api.vercel.com/v10/projects/${encodeURIComponent(targetProjectId)}/domains/${encodeURIComponent(existing.domain)}/verify${queryParams}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${creds.token}` }
        }
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw httpError2(
          502,
          "VERCEL_API_ERROR",
          payload.error?.message || `Vercel verification check failed (${response.status}).`
        );
      }
      const nextStatus = payload.verified ? "Verified" : "Pending DNS";
      const updated = await db.updateDomain(existing.id, userId, {
        ssl_status: nextStatus,
        verification_record: {
          mode: "vercel",
          vercelConfigured: true,
          vercelProjectId: targetProjectId,
          verified: Boolean(payload.verified),
          verification: Array.isArray(payload.verification) ? payload.verification : [],
          checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
          note: payload.verified ? "DNS verified and TLS active on Vercel." : "Pending DNS propagation on Vercel."
        }
      });
      await logEvent({
        userId,
        projectId: project.id,
        action: payload.verified ? "domain.verified" : "domain.verification_pending",
        resourceType: "project_domain",
        resourceId: existing.id,
        metadata: { domain: existing.domain, verified: Boolean(payload.verified) }
      });
      return formatDomainDto(updated, project.name);
    },
    async deleteDomain(projectIdRaw, domainIdRaw, userId) {
      const project = await requireOwnedProject(projectIdRaw, userId);
      const domainId = assertValidUuid(domainIdRaw, "domainId");
      const existing = await db.getDomainById(domainId);
      if (!existing || existing.project_id !== project.id) {
        throw httpError2(404, "DOMAIN_NOT_FOUND", "Domain record not found.");
      }
      if (existing.user_id !== userId) {
        throw httpError2(403, "FORBIDDEN", "Forbidden: you do not own this domain.");
      }
      await db.deleteDomain(existing.id, userId);
      await logEvent({
        userId,
        projectId: project.id,
        action: "domain.deleted",
        resourceType: "project_domain",
        resourceId: existing.id,
        metadata: { domain: existing.domain }
      });
      return { ok: true, deletedId: existing.id };
    },
    // --- 5. Encrypted API Configurations ---
    async listApiConfigurations(userId, projectIdRaw) {
      let filterProjectId;
      if (projectIdRaw) {
        const owned = await requireOwnedProject(projectIdRaw, userId);
        filterProjectId = owned.id;
      }
      const rows = await db.listApiConfigurationsByUser(userId, filterProjectId);
      return rows.map(formatApiConfigurationDto);
    },
    async upsertApiConfiguration(userId, body) {
      const provider = typeof body.provider === "string" ? body.provider.trim().toLowerCase() : "";
      if (!ALLOWED_API_PROVIDERS.has(provider)) {
        throw httpError2(
          400,
          "INVALID_PROVIDER",
          `Unsupported provider "${provider}". Allowed providers: ${Array.from(ALLOWED_API_PROVIDERS).join(", ")}.`
        );
      }
      const configName = typeof body.configName === "string" && body.configName.trim() ? body.configName.trim().slice(0, 80) : `${provider}-default`;
      let projectId = null;
      if (typeof body.projectId === "string" && body.projectId.trim()) {
        const owned = await requireOwnedProject(body.projectId, userId);
        projectId = owned.id;
      }
      const publicMetadata = sanitizePublicMetadata(body.publicMetadata);
      const isActive = body.isActive === void 0 ? true : Boolean(body.isActive);
      const secretRaw = typeof body.secret === "string" && body.secret.trim().length > 0 ? body.secret.trim() : null;
      if (secretRaw && secretRaw.length > 8192) {
        throw httpError2(400, "SECRET_TOO_LONG", "Credential secret exceeds maximum length.");
      }
      const existing = await db.findApiConfigurationByKey({
        userId,
        projectId,
        provider,
        configName
      });
      if (!existing && !secretRaw) {
        throw httpError2(400, "SECRET_REQUIRED", "A credential secret or token is required.");
      }
      let encryptedSecret = existing?.encrypted_secret ?? null;
      let keyLast4 = existing?.key_last4 ?? null;
      if (secretRaw) {
        encryptedSecret = encryptSecret(secretRaw, `api_key:${userId}:${provider}`);
        keyLast4 = getSecretLast4(secretRaw);
      }
      const saved = existing ? await db.updateApiConfiguration(existing.id, userId, {
        encrypted_secret: encryptedSecret,
        key_last4: keyLast4,
        public_metadata: { ...existing.public_metadata ?? {}, ...publicMetadata },
        is_active: isActive,
        last_verified_at: secretRaw ? (/* @__PURE__ */ new Date()).toISOString() : existing.last_verified_at
      }) : await db.insertApiConfiguration({
        user_id: userId,
        project_id: projectId,
        provider,
        config_name: configName,
        encrypted_secret: encryptedSecret,
        key_last4: keyLast4,
        public_metadata: publicMetadata,
        is_active: isActive,
        last_verified_at: secretRaw ? (/* @__PURE__ */ new Date()).toISOString() : null
      });
      await logEvent({
        userId,
        projectId,
        action: "api_config.saved",
        resourceType: "api_configuration",
        resourceId: saved.id,
        metadata: {
          provider,
          configName,
          hasSecret: Boolean(saved.encrypted_secret),
          isActive: saved.is_active
        }
      });
      return formatApiConfigurationDto(saved);
    },
    async updateApiConfiguration(configIdRaw, userId, body) {
      const configId = assertValidUuid(configIdRaw, "configId");
      const existing = await db.getApiConfigurationById(configId);
      if (!existing) {
        throw httpError2(404, "API_CONFIG_NOT_FOUND", "API configuration not found.");
      }
      if (existing.user_id !== userId) {
        await logEvent({
          userId,
          projectId: existing.project_id,
          action: "security.forbidden_api_config_access",
          resourceType: "api_configuration",
          resourceId: existing.id,
          severity: "warning"
        });
        throw httpError2(403, "FORBIDDEN", "Forbidden: you do not own this API configuration.");
      }
      const patch = {};
      if (typeof body.configName === "string" && body.configName.trim()) {
        patch.config_name = body.configName.trim().slice(0, 80);
      }
      if (typeof body.secret === "string" && body.secret.trim()) {
        const clean = body.secret.trim();
        patch.encrypted_secret = encryptSecret(clean, `api_key:${userId}:${existing.provider}`);
        patch.key_last4 = getSecretLast4(clean);
        patch.last_verified_at = (/* @__PURE__ */ new Date()).toISOString();
      }
      if (body.publicMetadata !== void 0) {
        patch.public_metadata = sanitizePublicMetadata(body.publicMetadata);
      }
      if (typeof body.isActive === "boolean") {
        patch.is_active = body.isActive;
      }
      if (Object.keys(patch).length === 0) {
        throw httpError2(400, "EMPTY_UPDATE", "No valid configuration fields provided to update.");
      }
      const updated = await db.updateApiConfiguration(existing.id, userId, patch);
      await logEvent({
        userId,
        projectId: existing.project_id,
        action: "api_config.updated",
        resourceType: "api_configuration",
        resourceId: existing.id,
        metadata: {
          provider: existing.provider,
          configName: updated.config_name,
          rotatedSecret: Boolean(patch.encrypted_secret),
          isActive: updated.is_active
        }
      });
      return formatApiConfigurationDto(updated);
    },
    async deleteApiConfiguration(configIdRaw, userId) {
      const configId = assertValidUuid(configIdRaw, "configId");
      const existing = await db.getApiConfigurationById(configId);
      if (!existing) {
        throw httpError2(404, "API_CONFIG_NOT_FOUND", "API configuration not found.");
      }
      if (existing.user_id !== userId) {
        throw httpError2(403, "FORBIDDEN", "Forbidden: you do not own this API configuration.");
      }
      await db.deleteApiConfiguration(existing.id, userId);
      await logEvent({
        userId,
        projectId: existing.project_id,
        action: "api_config.deleted",
        resourceType: "api_configuration",
        resourceId: existing.id,
        metadata: { provider: existing.provider, configName: existing.config_name }
      });
      return { ok: true, deletedId: existing.id };
    },
    // --- 6. Read-Only User Activity Logs ---
    async listActivityLogs(userId, query) {
      let projectId;
      if (typeof query?.projectId === "string" && query.projectId.trim()) {
        if (!isValidUuid2(query.projectId)) {
          throw httpError2(400, "INVALID_PROJECT_ID", "Invalid projectId filter.");
        }
        const owned = await requireOwnedProject(query.projectId, userId);
        projectId = owned.id;
      }
      let severity;
      if (typeof query?.severity === "string" && query.severity.trim()) {
        if (query.severity !== "info" && query.severity !== "warning" && query.severity !== "critical") {
          throw httpError2(400, "INVALID_SEVERITY", "severity must be info, warning, or critical.");
        }
        severity = query.severity;
      }
      const rawLimit = Number(query?.limit ?? 50);
      const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, Math.floor(rawLimit))) : 50;
      const [rows, projectNames] = await Promise.all([
        db.listActivityLogsByUser(userId, { projectId, severity, limit }),
        resolveProjectNameMap(userId)
      ]);
      return rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        projectId: row.project_id,
        projectName: row.project_id ? projectNames.get(row.project_id) ?? null : null,
        action: row.action,
        resourceType: row.resource_type,
        resourceId: row.resource_id,
        severity: row.severity,
        ipAddress: row.ip_address,
        metadata: row.metadata && typeof row.metadata === "object" ? row.metadata : {},
        createdAt: row.created_at
      }));
    },
    isEncryptionConfigured: isEncryptionConfigured()
  };
}

// server.ts
var import_meta = {};
function parseAiChangesBlockServer(rawText) {
  const fenceRegex = /```projectforge-changes\s*\n([\s\S]*?)```/i;
  const match = rawText.match(fenceRegex);
  if (!match) {
    return { displayContent: rawText.trim(), changedFiles: [], pendingChanges: null };
  }
  const displayContent = rawText.replace(fenceRegex, "").trim();
  try {
    const parsed = JSON.parse(match[1].trim());
    const operations = (parsed.operations ?? []).filter((op) => op && typeof op.path === "string" && op.path.trim().length > 0).map((op) => ({
      action: op.action === "delete" ? "delete" : "upsert",
      path: op.path.trim().replace(/^\/+/, ""),
      ...typeof op.language === "string" ? { language: op.language } : {},
      content: typeof op.content === "string" ? op.content : ""
    }));
    if (operations.length === 0) {
      return { displayContent: displayContent || rawText.trim(), changedFiles: [], pendingChanges: null };
    }
    return {
      displayContent: displayContent || parsed.summary || "Generated file modifications.",
      changedFiles: operations.map((op) => op.path),
      pendingChanges: {
        mode: parsed.mode === "create" ? "create" : "edit",
        summary: parsed.summary || `${operations.length} file change(s) ready`,
        operations,
        status: "pending"
      }
    };
  } catch {
    return { displayContent: rawText.trim(), changedFiles: [], pendingChanges: null };
  }
}
function createApp(options) {
  const app2 = (0, import_express.default)();
  app2.set("trust proxy", 1);
  app2.use((0, import_cookie_parser.default)());
  app2.use("/api/billing/webhooks/stripe", import_express.default.raw({ type: "application/json", limit: "2mb" }));
  app2.use("/api/billing/webhooks/razorpay", import_express.default.raw({ type: "application/json", limit: "2mb" }));
  app2.use("/api/database/storage/upload", import_express.default.json({ limit: "8mb" }));
  app2.use("/api/github/repos", import_express.default.json({ limit: "10mb" }));
  app2.use("/api/projects", import_express.default.json({ limit: "6mb" }));
  app2.use(import_express.default.json({ limit: "2mb" }));
  const workspaceService = options?.workspaceStore ?? createWorkspaceService();
  const platformOps = options?.platformOps ?? createPlatformOpsService();
  const { requireAuth, requireAdmin } = createAuthMiddlewares(options);
  const authRateLimiter = createRateLimiter({ windowMs: 6e4, maxRequests: 30 });
  const adminRateLimiter = createRateLimiter({ windowMs: 6e4, maxRequests: 60 });
  function requireAllowedOrigin(req, res) {
    const origin = req.headers.origin;
    if (!origin) {
      if (!isProductionRuntime() && !isServerlessRuntime()) return true;
      res.status(403).json({ error: "Forbidden origin" });
      return false;
    }
    if (isAllowedRequestOrigin(origin)) {
      return true;
    }
    res.status(403).json({ error: "Forbidden origin" });
    return false;
  }
  app2.use("/api/auth", authRateLimiter);
  app2.use("/api/database", (req, res, next) => {
    const start = Date.now();
    const routePath = (req.originalUrl || `/api/database${req.path}`).split("?")[0];
    res.on("finish", () => {
      if (routePath === "/api/database/api-usage") return;
      recordApiUsage(routePath, req.method, Date.now() - start, res.statusCode >= 400);
    });
    next();
  });
  app2.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app2.get("/api/auth/config", (_req, res) => {
    const flags = getSupabaseEnvFlags();
    res.json({
      configured: flags.urlConfigured && flags.anonKeyConfigured,
      url: flags.url || null,
      anonKey: flags.anonKey || null
    });
  });
  app2.get("/api/ai/providers", requireAuth, (_req, res) => {
    res.json({
      defaultProvider: "gemini",
      defaultModelId: DEFAULT_AI_MODEL_ID,
      providers: getProviderCatalogWithStatus()
    });
  });
  app2.post("/api/ai/chat", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    if (!body?.prompt?.trim() || !body?.modelId) {
      res.status(400).json({ error: "Both modelId and prompt are required." });
      return;
    }
    const wsUser = req.authUser;
    let verifiedProjectId = null;
    if (typeof body.projectId === "string" && body.projectId.trim()) {
      try {
        const owned = await platformOps.verifyAiChatProjectAccess(body.projectId.trim(), wsUser.userId);
        verifiedProjectId = owned.id;
      } catch (err) {
        const e = err;
        res.status(e.status || 403).json({
          error: e.message || "Forbidden project access.",
          code: e.code || "PROJECT_FORBIDDEN"
        });
        return;
      }
    }
    const providerId = body.modelId.startsWith("gpt-") ? "openai" : body.modelId.startsWith("claude-") ? "anthropic" : "gemini";
    try {
      await assertCanUseAi(wsUser.userId, body.modelId, providerId);
    } catch (limitErr) {
      const e = limitErr;
      res.status(e.status || 402).json({
        error: e.message,
        code: e.code || "USAGE_LIMIT_EXCEEDED"
      });
      return;
    }
    const abortController = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    const sendEvent = (event, data) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
    };
    let outputChars = 0;
    let rawOutput = "";
    const promptTrimmed = body.prompt.trim();
    try {
      await streamAICodingResponse({
        modelId: body.modelId,
        prompt: promptTrimmed,
        mode: body.mode === "edit" ? "edit" : "scaffold",
        projectName: body.projectName || "Workspace Project",
        framework: body.framework || "React + Vite",
        files: Array.isArray(body.files) ? body.files : [],
        history: Array.isArray(body.history) ? body.history : [],
        signal: abortController.signal,
        onTextChunk: (delta) => {
          outputChars += delta.length;
          rawOutput += delta;
          sendEvent("chunk", { delta });
        }
      });
      let creditsUsed = 0;
      let estimatedOutputTokens = Math.ceil(outputChars / 4);
      const estimatedInputTokens = Math.max(1, Math.ceil(promptTrimmed.length / 4));
      if (outputChars > 0) {
        const usage = await recordAiUsage({
          userId: wsUser.userId,
          modelId: body.modelId,
          providerId,
          inputChars: promptTrimmed.length,
          outputChars
        });
        creditsUsed = usage.creditsDeducted;
        estimatedOutputTokens = Math.max(0, usage.estimatedTokens - estimatedInputTokens);
      }
      let persistedIds = {};
      if (verifiedProjectId && !abortController.signal.aborted) {
        const parsedChanges = parseAiChangesBlockServer(rawOutput);
        try {
          const savedTurn = await platformOps.recordAiChatTurn({
            projectId: verifiedProjectId,
            userId: wsUser.userId,
            prompt: promptTrimmed,
            providerId,
            modelId: body.modelId,
            responseContent: parsedChanges.displayContent || rawOutput.trim(),
            changedFiles: parsedChanges.changedFiles,
            pendingChanges: parsedChanges.pendingChanges,
            tokensInput: estimatedInputTokens,
            tokensOutput: estimatedOutputTokens,
            creditsUsed
          });
          persistedIds = {
            userMessageId: savedTurn.userMessage.id,
            assistantMessageId: savedTurn.assistantMessage.id
          };
        } catch {
        }
      }
      sendEvent("done", { ok: true, ...persistedIds });
      res.end();
    } catch (err) {
      const errObj = err;
      let persistedIds = {};
      if (verifiedProjectId && !abortController.signal.aborted) {
        try {
          const savedTurn = await platformOps.recordAiChatTurn({
            projectId: verifiedProjectId,
            userId: wsUser.userId,
            prompt: promptTrimmed,
            providerId,
            modelId: body.modelId,
            responseContent: rawOutput.trim(),
            tokensInput: Math.max(1, Math.ceil(promptTrimmed.length / 4)),
            tokensOutput: Math.ceil(outputChars / 4),
            creditsUsed: 0,
            errorMessage: errObj.message || "AI generation failed.",
            errorCode: errObj.code || "PROVIDER_ERROR"
          });
          persistedIds = {
            userMessageId: savedTurn.userMessage.id,
            assistantMessageId: savedTurn.assistantMessage.id
          };
        } catch {
        }
      }
      if (!abortController.signal.aborted) {
        sendEvent("error", {
          message: errObj.message || "AI generation failed.",
          code: errObj.code || "PROVIDER_ERROR",
          provider: errObj.provider,
          envVar: errObj.envVar,
          ...persistedIds
        });
      }
      res.end();
    }
  });
  app2.post("/api/preview/bundle", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    if (!body || !Array.isArray(body.files)) {
      res.status(400).json({ ok: false, error: "Missing workspace files array." });
      return;
    }
    const result = await bundleProjectPreview(body.files);
    res.status(result.ok ? 200 : 422).json(result);
  });
  app2.get("/api/cloud/providers", requireAuth, (_req, res) => {
    const providers = getCloudProvidersStatus();
    res.json({
      configured: providers.some((p) => p.configured),
      providers
    });
  });
  app2.get("/api/cloud/workspaces/:projectId", requireAuth, (req, res) => {
    try {
      const snapshot = getWorkspaceSnapshot(req.params.projectId, req.authUser.userId);
      res.json({ workspace: snapshot });
    } catch (err) {
      const errObj = err;
      res.status(errObj.status || 500).json({
        error: errObj.message,
        code: errObj.code || "WORKSPACE_ERROR"
      });
    }
  });
  app2.post("/api/cloud/workspaces/start", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    if (!body?.projectId || !Array.isArray(body.files)) {
      res.status(400).json({ error: "projectId and files are required." });
      return;
    }
    const wsUser = req.authUser;
    try {
      await assertCanUseCloud(wsUser.userId);
      const workspace = await startCloudWorkspace({
        projectId: body.projectId,
        ownerUserId: wsUser.userId,
        projectName: body.projectName || "Workspace",
        framework: body.framework || "React + Vite",
        providerId: body.providerId === "daytona" ? "daytona" : "e2b",
        files: body.files
      });
      await recordCloudUsage(wsUser.userId, 1);
      res.json({ workspace });
    } catch (err) {
      const errObj = err;
      res.status(errObj.status || 500).json({
        error: errObj.message,
        code: errObj.code || "CLOUD_START_ERROR",
        provider: errObj.provider,
        envVar: errObj.envVar
      });
    }
  });
  app2.post("/api/cloud/workspaces/:projectId/stop", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const workspace = await stopCloudWorkspace(req.params.projectId, req.authUser.userId);
      res.json({ workspace });
    } catch (err) {
      const errObj = err;
      res.status(errObj.status || 500).json({
        error: err instanceof Error ? err.message : "Failed to stop cloud workspace.",
        code: errObj.code
      });
    }
  });
  app2.post("/api/cloud/workspaces/:projectId/sync", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    if (!body || !Array.isArray(body.files)) {
      res.status(400).json({ error: "files array is required." });
      return;
    }
    try {
      const result = await syncCloudWorkspaceFiles(
        req.params.projectId,
        req.authUser.userId,
        body.files
      );
      res.json(result);
    } catch (err) {
      const errObj = err;
      res.status(errObj.status || 500).json({
        error: errObj.message,
        code: errObj.code
      });
    }
  });
  app2.post("/api/cloud/workspaces/:projectId/exec", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    if (!body?.command?.trim()) {
      res.status(400).json({ error: "command is required." });
      return;
    }
    const wsUser = req.authUser;
    try {
      getWorkspaceSnapshot(req.params.projectId, wsUser.userId);
      await assertCanUseCloud(wsUser.userId);
    } catch (limitErr) {
      const e = limitErr;
      res.status(e.status || 402).json({ error: e.message, code: e.code || "CLOUD_LIMIT_EXCEEDED" });
      return;
    }
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    const sendEvent = (event, data) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
    };
    const startedAt = Date.now();
    try {
      const result = await runCloudCommandStream({
        projectId: req.params.projectId,
        ownerUserId: wsUser.userId,
        command: body.command.trim(),
        background: Boolean(body.background),
        onLog: (stream, line) => {
          sendEvent("log", { stream, line });
        }
      });
      const elapsedMinutes = Math.max(0.1, (Date.now() - startedAt) / 6e4);
      await recordCloudUsage(wsUser.userId, elapsedMinutes);
      sendEvent("done", { exitCode: result.exitCode });
      res.end();
    } catch (err) {
      const errObj = err;
      sendEvent("error", {
        message: errObj.message || "Command execution failed.",
        code: errObj.code || "EXEC_ERROR",
        envVar: errObj.envVar
      });
      res.end();
    }
  });
  app2.post("/api/cloud/workspaces/:projectId/dev-server", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    const wsUser = req.authUser;
    try {
      getWorkspaceSnapshot(req.params.projectId, wsUser.userId);
    } catch (ownErr) {
      const e = ownErr;
      res.status(e.status || 403).json({ error: e.message, code: e.code || "WORKSPACE_FORBIDDEN" });
      return;
    }
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    const sendEvent = (event, data) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
    };
    try {
      const result = await startCloudDevServer({
        projectId: req.params.projectId,
        ownerUserId: wsUser.userId,
        framework: body?.framework || "React + Vite",
        onLog: (stream, line) => {
          sendEvent("log", { stream, line });
        }
      });
      sendEvent("done", { previewUrl: result.previewUrl });
      res.end();
    } catch (err) {
      const errObj = err;
      sendEvent("error", {
        message: errObj.message || "Failed to launch dev server.",
        code: errObj.code || "DEV_SERVER_ERROR"
      });
      res.end();
    }
  });
  app2.use("/api/database", adminRateLimiter, requireAuth, requireAdmin);
  const getChallengeTokenFromRequest = (req) => {
    const headerVal = req.headers["x-destructive-confirmation"];
    if (typeof headerVal === "string" && headerVal.trim()) return headerVal.trim();
    const bodyVal = req.body?.challengeToken;
    return typeof bodyVal === "string" && bodyVal.trim() ? bodyVal.trim() : void 0;
  };
  app2.post("/api/database/destructive-challenge", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    const action = typeof body?.action === "string" ? body.action.trim() : "";
    const target = typeof body?.target === "string" ? body.target.trim() : "";
    if (!action || !target) {
      res.status(400).json({ error: "Both action and target are required to issue confirmation." });
      return;
    }
    try {
      const challenge = await issueDestructiveChallenge({
        userId: req.authUser.userId,
        action,
        target
      });
      res.json({ ok: true, ...challenge });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "CHALLENGE_ERROR" });
    }
  });
  app2.get("/api/database/status", async (_req, res) => {
    const status = await supabaseProviderAdapter.getStatus();
    res.json({
      status,
      providers: getRegisteredDatabaseProviders(status.connected)
    });
  });
  app2.post("/api/database/test-connection", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const status = await supabaseProviderAdapter.testConnection();
    res.json({
      status,
      providers: getRegisteredDatabaseProviders(status.connected)
    });
  });
  app2.get("/api/database/api-usage", (_req, res) => {
    res.json({ metrics: getApiUsageMetrics() });
  });
  app2.get("/api/database/tables", async (req, res) => {
    const schema = typeof req.query.schema === "string" ? req.query.schema : void 0;
    try {
      const tables = await listLiveSchemaTables(schema);
      res.json({ tables });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "DB_ERROR" });
    }
  });
  app2.post("/api/database/tables/ddl-preview", (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    try {
      const ddl = buildCreateTableDdl({
        schema: body.schema || "public",
        tableName: body.tableName || "",
        columns: body.columns || [],
        rlsEnabled: Boolean(body.rlsEnabled ?? true)
      });
      res.json({ ddl });
    } catch (err) {
      const e = err;
      res.status(e.status || 400).json({ error: e.message });
    }
  });
  app2.post("/api/database/tables", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    try {
      const result = await executeLiveCreateTable({
        schema: body.schema || "public",
        tableName: body.tableName || "",
        columns: body.columns || [],
        rlsEnabled: Boolean(body.rlsEnabled ?? true)
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "DB_ERROR" });
    }
  });
  app2.post("/api/database/tables/rename", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    try {
      const result = await executeLiveRenameTable(
        body.schema || "public",
        body.oldName || "",
        body.newName || ""
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "DB_ERROR" });
    }
  });
  app2.post("/api/database/tables/drop", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    const schema = body.schema || "public";
    const tableName = body.tableName || "";
    const challenge = await consumeDestructiveChallenge({
      challengeToken: getChallengeTokenFromRequest(req),
      userId: req.authUser.userId,
      action: "tables.drop",
      target: `${schema}.${tableName}`
    });
    if (!challenge.ok) {
      res.status(challenge.reason.includes("different user") ? 403 : 409).json({
        ok: false,
        error: challenge.reason,
        code: "DESTRUCTIVE_APPROVAL_REQUIRED"
      });
      return;
    }
    try {
      const result = await executeLiveDropTable(schema, tableName, true);
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "DB_ERROR" });
    }
  });
  app2.post("/api/database/tables/columns", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    if (!body.column) {
      res.status(400).json({ error: "Column definition is required." });
      return;
    }
    try {
      const result = await executeLiveAddColumn(
        body.schema || "public",
        body.tableName || "",
        body.column
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "DB_ERROR" });
    }
  });
  app2.post("/api/database/tables/rows/insert", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    try {
      const result = await executeLiveInsertRow(
        body.schema || "public",
        body.tableName || "",
        body.row || {}
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "DB_ERROR" });
    }
  });
  app2.post("/api/database/tables/rows/update", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    try {
      const result = await executeLiveUpdateRow(
        body.schema || "public",
        body.tableName || "",
        body.pkColumn || "id",
        body.pkValue ?? "",
        body.updates || {}
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "DB_ERROR" });
    }
  });
  app2.post("/api/database/tables/rows/delete", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    const schema = body.schema || "public";
    const tableName = body.tableName || "";
    const pkColumn = body.pkColumn || "id";
    const pkValue = body.pkValue ?? "";
    const challenge = await consumeDestructiveChallenge({
      challengeToken: getChallengeTokenFromRequest(req),
      userId: req.authUser.userId,
      action: "tables.rows.delete",
      target: `${schema}.${tableName}.${pkColumn}:${String(pkValue)}`
    });
    if (!challenge.ok) {
      res.status(challenge.reason.includes("different user") ? 403 : 409).json({
        ok: false,
        error: challenge.reason,
        code: "DESTRUCTIVE_APPROVAL_REQUIRED"
      });
      return;
    }
    try {
      const result = await executeLiveDeleteRow(schema, tableName, pkColumn, pkValue, true);
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "DB_ERROR" });
    }
  });
  app2.post("/api/database/sql/format", (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    res.json({ formattedSql: formatSqlQuery(body?.sql || "") });
  });
  app2.post("/api/database/sql/analyze", (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    res.json(analyzeSqlSafety(body?.sql || ""));
  });
  app2.post("/api/database/sql/execute", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    const rawSql = (body?.sql || "").trim();
    const safety = analyzeSqlSafety(rawSql);
    let serverApproved = false;
    if (safety.isDestructive) {
      const challenge = await consumeDestructiveChallenge({
        challengeToken: getChallengeTokenFromRequest(req),
        userId: req.authUser.userId,
        action: "sql.execute",
        target: rawSql
      });
      if (!challenge.ok) {
        res.status(challenge.reason.includes("different user") ? 403 : 409).json({
          ok: false,
          error: challenge.reason,
          code: "DESTRUCTIVE_APPROVAL_REQUIRED",
          destructiveStatements: safety.destructiveStatements
        });
        return;
      }
      serverApproved = true;
    }
    try {
      const result = await executeLiveSql(rawSql, serverApproved);
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({
        ok: false,
        error: e.message,
        code: e.code || "SQL_ERROR",
        destructiveStatements: e.destructiveStatements
      });
    }
  });
  app2.post("/api/database/ai/generate", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    if (!body?.prompt?.trim()) {
      res.status(400).json({ error: "Prompt is required to generate a database schema." });
      return;
    }
    try {
      const result = await generateAiDatabaseSchema({
        prompt: body.prompt,
        targetSchema: body.targetSchema || "public",
        scopeName: body.scopeName || "Workspace Database",
        existingTables: Array.isArray(body.existingTables) ? body.existingTables : []
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({
        ok: false,
        error: e.message,
        code: e.code || "AI_SCHEMA_ERROR",
        envVar: e.envVar
      });
    }
  });
  app2.post("/api/database/migrations/apply", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    const rawSql = (body?.sql || "").trim();
    if (!rawSql) {
      res.status(400).json({ error: "Migration SQL is required." });
      return;
    }
    const safety = analyzeSqlSafety(rawSql);
    let serverApproved = false;
    if (safety.isDestructive) {
      const challenge = await consumeDestructiveChallenge({
        challengeToken: getChallengeTokenFromRequest(req),
        userId: req.authUser.userId,
        action: "migrations.apply",
        target: rawSql
      });
      if (!challenge.ok) {
        res.status(challenge.reason.includes("different user") ? 403 : 409).json({
          ok: false,
          error: challenge.reason,
          code: "DESTRUCTIVE_APPROVAL_REQUIRED",
          destructiveStatements: safety.destructiveStatements
        });
        return;
      }
      serverApproved = true;
    }
    try {
      const result = await applyLiveMigration({
        name: body.name || `migration_${Date.now()}`,
        sql: rawSql,
        approvedDestructive: serverApproved
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({
        ok: false,
        error: e.message,
        code: e.code || "MIGRATION_ERROR",
        destructiveStatements: e.destructiveStatements
      });
    }
  });
  app2.get("/api/database/auth/users", async (_req, res) => {
    try {
      const users = await listSupabaseUsers();
      res.json({ users });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "AUTH_ERROR" });
    }
  });
  app2.post("/api/database/auth/users", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    try {
      const user = await createSupabaseUser({
        email: body.email || "",
        password: body.password || "",
        emailConfirm: body.emailConfirm
      });
      res.json({ ok: true, user });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "AUTH_ERROR" });
    }
  });
  app2.post("/api/database/auth/users/password", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    try {
      const result = await updateSupabaseUserPassword(body.userId || "", body.newPassword || "");
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "AUTH_ERROR" });
    }
  });
  app2.post("/api/database/auth/users/delete", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    const targetUserId = (body.userId || "").trim();
    const challenge = await consumeDestructiveChallenge({
      challengeToken: getChallengeTokenFromRequest(req),
      userId: req.authUser.userId,
      action: "auth.users.delete",
      target: targetUserId
    });
    if (!challenge.ok) {
      res.status(challenge.reason.includes("different user") ? 403 : 409).json({
        ok: false,
        error: challenge.reason,
        code: "DESTRUCTIVE_APPROVAL_REQUIRED"
      });
      return;
    }
    try {
      const result = await deleteSupabaseUser(targetUserId, true);
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "AUTH_ERROR" });
    }
  });
  app2.get("/api/database/storage/buckets", async (_req, res) => {
    try {
      const buckets = await listStorageBuckets();
      res.json({ buckets });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "STORAGE_ERROR" });
    }
  });
  app2.post("/api/database/storage/buckets", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    try {
      const bucket = await createStorageBucket({
        name: body.name || "",
        isPublic: Boolean(body.isPublic),
        allowedMimeTypes: body.allowedMimeTypes
      });
      res.json({ ok: true, bucket });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "STORAGE_ERROR" });
    }
  });
  app2.get("/api/database/storage/objects", async (req, res) => {
    const bucket = typeof req.query.bucket === "string" ? req.query.bucket : "";
    try {
      const files = await listBucketObjects(bucket);
      res.json({ files });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "STORAGE_ERROR" });
    }
  });
  app2.post("/api/database/storage/upload", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    try {
      const result = await uploadBucketObject({
        bucket: body.bucket || "",
        fileName: body.fileName || "",
        contentBase64: body.contentBase64 || "",
        mimeType: body.mimeType
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "STORAGE_ERROR" });
    }
  });
  app2.post("/api/database/storage/delete", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    const bucket = body.bucket || "";
    const fileName = body.fileName || "";
    const challenge = await consumeDestructiveChallenge({
      challengeToken: getChallengeTokenFromRequest(req),
      userId: req.authUser.userId,
      action: "storage.delete",
      target: `${bucket}/${fileName}`
    });
    if (!challenge.ok) {
      res.status(challenge.reason.includes("different user") ? 403 : 409).json({
        ok: false,
        error: challenge.reason,
        code: "DESTRUCTIVE_APPROVAL_REQUIRED"
      });
      return;
    }
    try {
      const result = await deleteBucketObject(bucket, fileName, true);
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "STORAGE_ERROR" });
    }
  });
  const GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
  const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";
  const GITHUB_SCOPE = "repo read:user user:email";
  const BASE_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/"
  };
  const STATE_COOKIE_BASE = {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/auth/callback"
  };
  async function requireGitHubToken(req, res) {
    const authUser = req.authUser;
    if (!authUser) {
      res.status(401).json({ error: "Authentication required.", code: "AUTH_REQUIRED" });
      return null;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME];
    const { entry, forbidden } = await getSessionEntryForUser(sid, authUser.userId);
    if (forbidden) {
      res.status(403).json({
        error: "Forbidden: GitHub session belongs to a different user.",
        code: "GITHUB_SESSION_FORBIDDEN"
      });
      return null;
    }
    if (!entry?.accessToken) {
      res.status(401).json({
        error: "GitHub account is not connected. Authorize GitHub OAuth to run live repository operations.",
        code: "GITHUB_NOT_CONNECTED"
      });
      return null;
    }
    return entry.accessToken;
  }
  app2.use("/api/github", requireAuth);
  app2.get("/api/github/auth/status", async (req, res) => {
    const clientIdConfigured = Boolean(process.env["GITHUB_CLIENT_ID"]?.trim());
    const clientSecretConfigured = Boolean(process.env["GITHUB_CLIENT_SECRET"]?.trim());
    const sid = req.cookies?.[SESSION_COOKIE_NAME];
    const { entry: session } = await getSessionEntryForUser(sid, req.authUser.userId);
    res.json({
      configured: clientIdConfigured && clientSecretConfigured,
      clientIdConfigured,
      clientSecretConfigured,
      connected: Boolean(session),
      user: session?.user ?? null,
      callbackUrl: getRedirectUri("/auth/callback", req)
    });
  });
  app2.get("/api/integrations/status", requireAuth, async (req, res) => {
    const supabaseStatus = await supabaseProviderAdapter.getStatus();
    const clientIdConfigured = Boolean(process.env["GITHUB_CLIENT_ID"]?.trim());
    const clientSecretConfigured = Boolean(process.env["GITHUB_CLIENT_SECRET"]?.trim());
    const sid = req.cookies?.[SESSION_COOKIE_NAME];
    const { entry: session } = await getSessionEntryForUser(sid, req.authUser.userId);
    const vercelStatus = await platformOps.getVercelIntegrationStatus(req.authUser.userId).catch(() => ({ configured: false, source: "none", projectId: null, teamId: null }));
    res.json({
      supabase: {
        ...supabaseStatus,
        providers: getRegisteredDatabaseProviders(supabaseStatus.connected)
      },
      github: {
        configured: clientIdConfigured && clientSecretConfigured,
        clientIdConfigured,
        clientSecretConfigured,
        connected: Boolean(session),
        user: session?.user ?? null,
        callbackUrl: getRedirectUri("/auth/callback", req)
      },
      vercel: vercelStatus,
      aiProviders: getProviderCatalogWithStatus(),
      cloudProviders: getCloudProvidersStatus(),
      paymentProviders: getPaymentProvidersStatus()
    });
  });
  app2.get("/api/github/auth/url", async (req, res) => {
    const clientId = process.env["GITHUB_CLIENT_ID"]?.trim();
    const clientSecret = process.env["GITHUB_CLIENT_SECRET"]?.trim();
    if (!clientId || !clientSecret) {
      res.status(503).json({
        error: "GitHub OAuth is not configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in Settings > Secrets.",
        code: "GITHUB_OAUTH_NOT_CONFIGURED",
        callbackUrl: getRedirectUri("/auth/callback", req)
      });
      return;
    }
    try {
      const { state, nonce } = await createOAuthState(req.authUser.userId);
      res.cookie(STATE_COOKIE_NAME, nonce, {
        ...STATE_COOKIE_BASE,
        maxAge: 10 * 60 * 1e3
      });
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: getRedirectUri("/auth/callback", req),
        scope: GITHUB_SCOPE,
        state
      });
      res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "OAUTH_STATE_ERROR" });
    }
  });
  app2.get(["/auth/callback", "/auth/callback/"], async (req, res) => {
    const error = typeof req.query["error"] === "string" ? req.query["error"] : void 0;
    const code = typeof req.query["code"] === "string" ? req.query["code"] : void 0;
    const state = typeof req.query["state"] === "string" ? req.query["state"] : void 0;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME];
    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);
    const consumed = await consumeOAuthState(state, stateNonce);
    if (error || !code || !consumed.valid) {
      res.status(400).type("html").send(renderOAuthCallbackHtml(false, error || "Invalid OAuth state"));
      return;
    }
    try {
      const tokenResp = await fetch(GITHUB_TOKEN_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({
          client_id: process.env["GITHUB_CLIENT_ID"] || "",
          client_secret: process.env["GITHUB_CLIENT_SECRET"] || "",
          code,
          redirect_uri: getRedirectUri("/auth/callback", req)
        })
      });
      const tokenData = await tokenResp.json();
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || "Token exchange failed");
      }
      const ghUser = await fetchGitHubUser(tokenData.access_token);
      const sessionId = import_node_crypto13.default.randomBytes(32).toString("hex");
      await saveSessionToken(sessionId, tokenData.access_token, ghUser, consumed.ownerUserId);
      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1e3
      });
      res.type("html").send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error("GitHub OAuth callback error:", err);
      res.status(500).type("html").send(
        renderOAuthCallbackHtml(
          false,
          err instanceof Error ? err.message : "GitHub token exchange failed"
        )
      );
    }
  });
  app2.post("/api/github/auth/logout", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const sid = req.cookies?.[SESSION_COOKIE_NAME];
    const { forbidden } = await getSessionEntryForUser(sid, req.authUser.userId);
    if (forbidden) {
      res.status(403).json({
        error: "Forbidden: GitHub session belongs to a different user.",
        code: "GITHUB_SESSION_FORBIDDEN"
      });
      return;
    }
    await deleteSessionToken(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });
  app2.get("/api/github/repos", async (req, res) => {
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    try {
      const repos = await listUserRepositories(token);
      res.json({ repos });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.post("/api/github/repos", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body;
    try {
      const repo = await createGitHubRepository(token, {
        name: body?.name || "",
        description: body?.description,
        isPrivate: Boolean(body?.isPrivate),
        autoInit: true
      });
      res.json({ ok: true, repo });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.post("/api/github/repos/import", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body;
    try {
      const repo = await importGitHubRepository(token, body?.fullName || "");
      res.json({ ok: true, repo });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.get("/api/github/repos/:owner/:repo/branches", async (req, res) => {
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    try {
      const branches = await listRepoBranches(token, req.params.owner, req.params.repo);
      res.json({ branches });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.post("/api/github/repos/:owner/:repo/branches", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body;
    try {
      const branch = await createRepoBranch(
        token,
        req.params.owner,
        req.params.repo,
        body?.branchName || "",
        body?.fromBranch || "main"
      );
      res.json({ ok: true, branch });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.delete("/api/github/repos/:owner/:repo/branches/:branch", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const approved = req.query["approved"] === "true" || Boolean(req.body?.approved);
    try {
      const result = await deleteRepoBranch(
        token,
        req.params.owner,
        req.params.repo,
        req.params.branch,
        approved
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.patch("/api/github/repos/:owner/:repo/default-branch", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body;
    try {
      const repo = await setDefaultBranch(
        token,
        req.params.owner,
        req.params.repo,
        body?.branch || ""
      );
      res.json({ ok: true, repo });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.get("/api/github/repos/:owner/:repo/commits", async (req, res) => {
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const branch = typeof req.query["branch"] === "string" ? req.query["branch"] : "main";
    try {
      const commits = await listRepoCommits(token, req.params.owner, req.params.repo, branch);
      res.json({ commits });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.get("/api/github/repos/:owner/:repo/tree", async (req, res) => {
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const branch = typeof req.query["branch"] === "string" ? req.query["branch"] : "main";
    try {
      const tree = await getRepoTree(token, req.params.owner, req.params.repo, branch);
      res.json(tree);
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.get("/api/github/repos/:owner/:repo/file", async (req, res) => {
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const filePath = typeof req.query["path"] === "string" ? req.query["path"] : "";
    const ref = typeof req.query["ref"] === "string" ? req.query["ref"] : "main";
    try {
      const file = await getRepoFileContent(token, req.params.owner, req.params.repo, filePath, ref);
      res.json(file);
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.get("/api/github/repos/:owner/:repo/compare", async (req, res) => {
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const base = typeof req.query["base"] === "string" ? req.query["base"] : "main";
    const head = typeof req.query["head"] === "string" ? req.query["head"] : "main";
    try {
      const comparison = await compareRepoRefs(
        token,
        req.params.owner,
        req.params.repo,
        base,
        head
      );
      res.json(comparison);
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.post("/api/github/repos/:owner/:repo/pull", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body;
    try {
      const snapshot = await pullBranchWorkspaceSnapshot(
        token,
        req.params.owner,
        req.params.repo,
        body?.branch || "main"
      );
      res.json({ ok: true, ...snapshot });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.post("/api/github/repos/:owner/:repo/push", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const token = await requireGitHubToken(req, res);
    if (!token) return;
    const body = req.body;
    try {
      const result = await pushWorkspaceChanges(token, {
        owner: req.params.owner,
        repo: req.params.repo,
        branch: body?.branch || "main",
        commitMessage: body?.commitMessage || "",
        files: Array.isArray(body?.files) ? body.files : [],
        deletedPaths: Array.isArray(body?.deletedPaths) ? body.deletedPaths : [],
        expectedParentSha: body?.expectedParentSha,
        approvedDestructive: Boolean(body?.approvedDestructive)
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "GITHUB_API_ERROR" });
    }
  });
  app2.get("/api/auth/session", requireAuth, (req, res) => {
    const user = req.authUser;
    res.json({
      authenticated: true,
      user: {
        userId: user.userId,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        isAdmin: isAdminAuthUser(user)
      }
    });
  });
  app2.post("/api/auth/logout", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const authUser = req.authUser;
    await revokeAccessToken(
      authUser.token,
      decodeJwtExpirySeconds(authUser.token) ?? void 0,
      authUser.userId
    );
    await deleteSessionTokensForUser(authUser.userId);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    const flags = getSupabaseEnvFlags();
    if (flags.urlConfigured && flags.serviceRoleConfigured) {
      try {
        await getSupabaseAdminClient().auth.admin.signOut(authUser.token);
      } catch {
      }
    }
    res.json({ ok: true });
  });
  const handleWorkspaceError = (res, err, fallbackMessage) => {
    const e = err;
    const status = typeof e.status === "number" && e.status >= 400 && e.status < 600 ? e.status : 500;
    const code = e.code || (status >= 500 ? "WORKSPACE_INTERNAL_ERROR" : "WORKSPACE_REQUEST_ERROR");
    const message = status >= 500 && code === "WORKSPACE_INTERNAL_ERROR" ? fallbackMessage : e.message || fallbackMessage;
    res.status(status).json({ error: message, code });
  };
  app2.get("/api/profile", requireAuth, async (req, res) => {
    try {
      const data = await workspaceService.getUserProfileAndPreferences(req.authUser);
      res.json(data);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load user profile.");
    }
  });
  app2.patch("/api/profile", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const data = await workspaceService.updateUserProfileAndPreferences(
        req.authUser,
        req.body ?? {}
      );
      res.json(data);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to update user profile.");
    }
  });
  app2.get("/api/projects", requireAuth, async (req, res) => {
    try {
      const projects = await workspaceService.listUserProjects(req.authUser.userId);
      res.json({ projects });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load projects.");
    }
  });
  app2.post("/api/projects", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const project = await workspaceService.createProject(
        req.authUser,
        req.body ?? {}
      );
      res.status(201).json({ project });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to create project.");
    }
  });
  app2.post("/api/projects/import-local", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.importLocalProjects(
        req.authUser,
        req.body ?? {}
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to import local workspace projects.");
    }
  });
  app2.get("/api/projects/:projectId", requireAuth, async (req, res) => {
    try {
      const project = await workspaceService.getProject(req.params.projectId, req.authUser.userId);
      res.json({ project });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load project.");
    }
  });
  app2.patch("/api/projects/:projectId", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const project = await workspaceService.updateProject(
        req.params.projectId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.json({ project });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to update project.");
    }
  });
  app2.delete("/api/projects/:projectId", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.deleteProject(req.params.projectId, req.authUser.userId);
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to delete project.");
    }
  });
  app2.post("/api/projects/:projectId/files", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.upsertSingleFile(
        req.params.projectId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to save file.");
    }
  });
  app2.put("/api/projects/:projectId/files/batch", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.saveFilesBatch(
        req.params.projectId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to save project files.");
    }
  });
  app2.post("/api/projects/:projectId/files/rename", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.renameProjectFile(
        req.params.projectId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to rename file.");
    }
  });
  app2.delete("/api/projects/:projectId/files", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const filePath = req.body?.path ?? req.query.path;
      const result = await workspaceService.deleteProjectFile(
        req.params.projectId,
        req.authUser.userId,
        filePath
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to delete file.");
    }
  });
  app2.post("/api/projects/:projectId/folders", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const folderPath = req.body?.folderPath ?? req.body?.path;
      const result = await workspaceService.createProjectFolder(
        req.params.projectId,
        req.authUser.userId,
        folderPath
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to create folder.");
    }
  });
  app2.patch("/api/projects/:projectId/folders/rename", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const project = await workspaceService.renameProjectFolder(
        req.params.projectId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.json({ project });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to rename folder.");
    }
  });
  app2.delete("/api/projects/:projectId/folders", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const body = req.body ?? {};
      const project = await workspaceService.deleteProjectFolder(req.params.projectId, req.authUser.userId, {
        folderPath: body.folderPath ?? req.query.folderPath,
        deleteFiles: body.deleteFiles ?? req.query.deleteFiles !== "false"
      });
      res.json({ project });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to delete folder.");
    }
  });
  app2.get("/api/projects/:projectId/versions", requireAuth, async (req, res) => {
    try {
      const versions = await workspaceService.listProjectVersions(req.params.projectId, req.authUser.userId);
      res.json({ versions });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load version history.");
    }
  });
  app2.post("/api/projects/:projectId/versions", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const version = await workspaceService.createProjectVersion(
        req.params.projectId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.status(201).json({ version });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to save version snapshot.");
    }
  });
  app2.post("/api/projects/:projectId/versions/:versionId/restore", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await workspaceService.restoreProjectVersion(
        req.params.projectId,
        req.params.versionId,
        req.authUser.userId
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to restore project version.");
    }
  });
  app2.get("/api/projects/:projectId/settings", requireAuth, async (req, res) => {
    try {
      const settings = await workspaceService.getProjectSettings(req.params.projectId, req.authUser.userId);
      res.json({ settings });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load project settings.");
    }
  });
  app2.put("/api/projects/:projectId/settings", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const settings = await workspaceService.updateProjectSettings(
        req.params.projectId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.json({ settings });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to update project settings.");
    }
  });
  app2.put("/api/projects/:projectId/messages", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const body = req.body ?? {};
      const messages = await workspaceService.syncProjectMessages(
        req.params.projectId,
        req.authUser.userId,
        body.messages
      );
      res.json({ messages });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to save AI conversation history.");
    }
  });
  app2.get("/api/projects/:projectId/ai-history", requireAuth, async (req, res) => {
    try {
      const history = await platformOps.listAiHistory(req.params.projectId, req.authUser.userId);
      res.json({ history });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load AI generation history.");
    }
  });
  app2.patch("/api/projects/:projectId/ai-history/:messageId/status", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const message = await platformOps.updateAiMessageStatus(
        req.params.projectId,
        req.params.messageId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.json({ message });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to update AI generation status.");
    }
  });
  app2.get("/api/deployments/vercel/status", requireAuth, async (req, res) => {
    try {
      const projectId = typeof req.query.projectId === "string" && req.query.projectId.trim() ? req.query.projectId.trim() : void 0;
      const status = await platformOps.getVercelIntegrationStatus(req.authUser.userId, projectId);
      res.json(status);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to check Vercel integration status.");
    }
  });
  app2.get("/api/deployments", requireAuth, async (req, res) => {
    try {
      const projectId = typeof req.query.projectId === "string" && req.query.projectId.trim() ? req.query.projectId.trim() : void 0;
      const deployments = await platformOps.listDeployments(req.authUser.userId, projectId);
      res.json({ deployments });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load deployments.");
    }
  });
  app2.post("/api/deployments", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const deployment = await platformOps.createDeployment(
        req.authUser.userId,
        req.body ?? {}
      );
      res.status(201).json({ deployment });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to create deployment.");
    }
  });
  app2.get("/api/deployments/:deploymentId", requireAuth, async (req, res) => {
    try {
      const deployment = await platformOps.getDeployment(
        req.params.deploymentId,
        req.authUser.userId
      );
      res.json({ deployment });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load deployment.");
    }
  });
  app2.post("/api/deployments/:deploymentId/sync", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const deployment = await platformOps.syncDeploymentStatus(
        req.params.deploymentId,
        req.authUser.userId
      );
      res.json({ deployment });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to sync deployment status.");
    }
  });
  app2.get("/api/env-vars", requireAuth, async (req, res) => {
    try {
      const projectId = typeof req.query.projectId === "string" && req.query.projectId.trim() ? req.query.projectId.trim() : void 0;
      const envVars = await platformOps.listEnvVars(req.authUser.userId, projectId);
      res.json({ envVars });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load environment variables.");
    }
  });
  app2.get("/api/projects/:projectId/env-vars", requireAuth, async (req, res) => {
    try {
      const envVars = await platformOps.listEnvVars(req.authUser.userId, req.params.projectId);
      res.json({ envVars });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load project environment variables.");
    }
  });
  app2.post("/api/projects/:projectId/env-vars", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const envVar = await platformOps.upsertEnvVar(
        req.params.projectId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.status(201).json({ envVar });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to save environment variable.");
    }
  });
  app2.patch("/api/projects/:projectId/env-vars/:envVarId", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const envVar = await platformOps.updateEnvVar(
        req.params.projectId,
        req.params.envVarId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.json({ envVar });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to update environment variable.");
    }
  });
  app2.delete("/api/projects/:projectId/env-vars/:envVarId", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await platformOps.deleteEnvVar(
        req.params.projectId,
        req.params.envVarId,
        req.authUser.userId
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to delete environment variable.");
    }
  });
  app2.get("/api/domains", requireAuth, async (req, res) => {
    try {
      const projectId = typeof req.query.projectId === "string" && req.query.projectId.trim() ? req.query.projectId.trim() : void 0;
      const domains = await platformOps.listDomains(req.authUser.userId, projectId);
      res.json({ domains });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load domains.");
    }
  });
  app2.get("/api/projects/:projectId/domains", requireAuth, async (req, res) => {
    try {
      const domains = await platformOps.listDomains(req.authUser.userId, req.params.projectId);
      res.json({ domains });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load project domains.");
    }
  });
  app2.post("/api/projects/:projectId/domains", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const domain = await platformOps.addDomain(
        req.params.projectId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.status(201).json({ domain });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to attach domain.");
    }
  });
  app2.post("/api/projects/:projectId/domains/:domainId/verify", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const domain = await platformOps.verifyDomain(
        req.params.projectId,
        req.params.domainId,
        req.authUser.userId
      );
      res.json({ domain });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to check domain verification.");
    }
  });
  app2.delete("/api/projects/:projectId/domains/:domainId", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await platformOps.deleteDomain(
        req.params.projectId,
        req.params.domainId,
        req.authUser.userId
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to delete domain.");
    }
  });
  app2.get("/api/api-configurations", requireAuth, async (req, res) => {
    try {
      const projectId = typeof req.query.projectId === "string" && req.query.projectId.trim() ? req.query.projectId.trim() : void 0;
      const configurations = await platformOps.listApiConfigurations(req.authUser.userId, projectId);
      res.json({ configurations });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load API configurations.");
    }
  });
  app2.post("/api/api-configurations", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const configuration = await platformOps.upsertApiConfiguration(
        req.authUser.userId,
        req.body ?? {}
      );
      res.status(201).json({ configuration });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to save API configuration.");
    }
  });
  app2.patch("/api/api-configurations/:configId", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const configuration = await platformOps.updateApiConfiguration(
        req.params.configId,
        req.authUser.userId,
        req.body ?? {}
      );
      res.json({ configuration });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to update API configuration.");
    }
  });
  app2.delete("/api/api-configurations/:configId", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const result = await platformOps.deleteApiConfiguration(
        req.params.configId,
        req.authUser.userId
      );
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to delete API configuration.");
    }
  });
  app2.get("/api/activity-logs", requireAuth, async (req, res) => {
    try {
      const logs = await platformOps.listActivityLogs(req.authUser.userId, {
        projectId: req.query.projectId,
        severity: req.query.severity,
        limit: req.query.limit
      });
      res.json({ logs });
    } catch (err) {
      handleWorkspaceError(res, err, "Failed to load activity logs.");
    }
  });
  app2.get("/api/billing/plans", requireAuth, async (_req, res) => {
    try {
      const plans = await getAllPlans();
      res.json({
        plans: plans.filter((p) => p.isActive),
        paymentProviders: getPaymentProvidersStatus()
      });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message || "Failed to load plans." });
    }
  });
  app2.get("/api/billing/overview", requireAuth, async (req, res) => {
    const wsUser = req.authUser;
    try {
      const overview = await getUserBillingOverview(wsUser.userId, wsUser.email);
      res.json({
        ...overview,
        user: {
          userId: wsUser.userId,
          email: wsUser.email,
          displayName: wsUser.displayName,
          role: wsUser.role,
          isAdmin: isAdminAuthUser(wsUser)
        }
      });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message || "Failed to load billing overview." });
    }
  });
  app2.post("/api/billing/subscription/downgrade-free", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser;
    try {
      const subscription = await downgradeToFreePlan(wsUser.userId, wsUser.email);
      res.json({ ok: true, subscription });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message || "Failed to switch to free plan." });
    }
  });
  app2.post("/api/billing/subscription/cancel", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser;
    const body = req.body;
    try {
      const subscription = await cancelUserSubscription({
        userId: wsUser.userId,
        userEmail: wsUser.email,
        immediate: Boolean(body?.immediate)
      });
      res.json({ ok: true, subscription });
    } catch (err) {
      const e = err;
      res.status(e.status || 400).json({ error: e.message });
    }
  });
  app2.post("/api/billing/subscription/renew", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser;
    try {
      const subscription = await renewUserSubscription(wsUser.userId, wsUser.email);
      res.json({ ok: true, subscription });
    } catch (err) {
      const e = err;
      res.status(e.status || 400).json({ error: e.message, code: e.code });
    }
  });
  app2.post("/api/billing/checkout", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser;
    const body = req.body;
    if (!body?.planId || !body?.provider) {
      res.status(400).json({ error: "planId and provider (stripe or razorpay) are required." });
      return;
    }
    try {
      const checkout = await initiateCheckout({
        userId: wsUser.userId,
        userEmail: wsUser.email,
        planId: body.planId,
        billingCycle: body.billingCycle === "yearly" ? "yearly" : "monthly",
        provider: body.provider === "razorpay" ? "razorpay" : "stripe"
      });
      res.json({ ok: true, checkout });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({
        error: e.message,
        code: e.code || "CHECKOUT_ERROR",
        provider: e.provider,
        missingEnvVars: e.missingEnvVars
      });
    }
  });
  app2.post("/api/billing/verify-payment", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser;
    const body = req.body;
    if (!body?.provider || !body?.orderOrSessionId) {
      res.status(400).json({ error: "provider and orderOrSessionId are required for verification." });
      return;
    }
    try {
      const result = await verifyClientPaymentReturn({
        userId: wsUser.userId,
        provider: body.provider === "razorpay" ? "razorpay" : "stripe",
        orderOrSessionId: body.orderOrSessionId,
        payload: body.payload ?? {}
      });
      res.status(result.verified ? 200 : 402).json(result);
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message, code: e.code || "VERIFICATION_ERROR" });
    }
  });
  app2.get("/api/billing/invoices/:invoiceId", requireAuth, async (req, res) => {
    const wsUser = req.authUser;
    try {
      const access = await getInvoiceWithAccessCheck(
        req.params.invoiceId,
        wsUser.userId,
        isAdminAuthUser(wsUser)
      );
      if (access.status === "not_found") {
        res.status(404).json({ error: "Invoice not found." });
        return;
      }
      if (access.status === "forbidden") {
        res.status(403).json({ error: "Forbidden: you do not own this invoice.", code: "INVOICE_FORBIDDEN" });
        return;
      }
      res.json({ invoice: access.invoice });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message || "Failed to load invoice." });
    }
  });
  app2.post("/api/usage/sync-metrics", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser;
    const body = req.body;
    try {
      const usage = await syncProjectMetrics({
        userId: wsUser.userId,
        projectCount: body?.projectCount,
        storageMb: body?.storageMb
      });
      res.json({ ok: true, usage });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message || "Failed to sync usage metrics." });
    }
  });
  app2.post("/api/usage/check-project", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser;
    const body = req.body;
    try {
      await assertCanCreateProject(wsUser.userId, Number(body?.currentCount ?? 0));
      res.json({ ok: true, allowed: true });
    } catch (err) {
      const e = err;
      res.status(e.status || 403).json({ ok: false, error: e.message, code: e.code });
    }
  });
  app2.post("/api/usage/record-deployment", requireAuth, async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const wsUser = req.authUser;
    try {
      const usage = await assertAndRecordDeployment(wsUser.userId);
      res.json({ ok: true, usage });
    } catch (err) {
      const e = err;
      res.status(e.status || 403).json({ ok: false, error: e.message, code: e.code });
    }
  });
  app2.post("/api/billing/webhooks/stripe", async (req, res) => {
    try {
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
      const sig = req.headers["stripe-signature"];
      const result = await handleStripeWebhook(rawBody, sig);
      res.json(result);
    } catch (err) {
      const e = err;
      res.status(e.status || 400).json({ error: e.message, code: e.code });
    }
  });
  app2.post("/api/billing/webhooks/razorpay", async (req, res) => {
    try {
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
      const sig = req.headers["x-razorpay-signature"];
      const result = await handleRazorpayWebhook(rawBody, sig);
      res.json(result);
    } catch (err) {
      const e = err;
      res.status(e.status || 400).json({ error: e.message, code: e.code });
    }
  });
  app2.use("/api/admin", adminRateLimiter, requireAuth, requireAdmin);
  app2.get("/api/admin/overview", async (_req, res) => {
    try {
      res.json(await getAdminAnalyticsOverview());
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message || "Failed to load admin overview." });
    }
  });
  app2.get("/api/admin/users", async (_req, res) => {
    try {
      res.json({ users: await listUsersForAdmin() });
    } catch (err) {
      const e = err;
      res.status(e.status || 500).json({ error: e.message || "Failed to list users." });
    }
  });
  app2.post("/api/admin/users/:userId/role", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const admin = req.authUser;
    const body = req.body;
    if (!body?.role || !["user", "admin", "super_admin"].includes(body.role)) {
      res.status(400).json({ error: "Valid role (user, admin, super_admin) is required." });
      return;
    }
    try {
      const updated = await updateUserAdminRole({
        targetUserId: req.params.userId,
        nextRole: body.role,
        actorUserId: admin.userId,
        actorEmail: admin.email
      });
      res.json({ ok: true, user: updated });
    } catch (err) {
      const e = err;
      res.status(e.status || 400).json({ error: e.message });
    }
  });
  app2.post("/api/admin/users/:userId/credits", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const admin = req.authUser;
    const body = req.body;
    try {
      const balance = await adjustCreditsByAdmin({
        targetUserId: req.params.userId,
        delta: Number(body?.delta ?? 0),
        reason: body?.reason || "",
        actorEmail: admin.email
      });
      res.json({ ok: true, balance });
    } catch (err) {
      const e = err;
      res.status(e.status || 400).json({ error: e.message });
    }
  });
  app2.patch("/api/admin/plans/:planId", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    try {
      const plan = await updatePlanLimitsByAdmin(
        req.params.planId,
        req.body
      );
      res.json({ ok: true, plan });
    } catch (err) {
      const e = err;
      res.status(e.status || 400).json({ error: e.message });
    }
  });
  app2.post("/api/admin/payments/:paymentId/refund", async (req, res) => {
    if (!requireAllowedOrigin(req, res)) return;
    const body = req.body;
    try {
      const payment = await issueRefundForPayment(req.params.paymentId, body?.reason);
      res.json({ ok: true, payment });
    } catch (err) {
      const e = err;
      res.status(e.status || 400).json({ error: e.message });
    }
  });
  app2.all("/api/*", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });
  return app2;
}
async function startServer(options) {
  const port = options?.port ?? Number(process.env.PORT || 3e3);
  const isProd = isProductionRuntime();
  const app2 = createApp();
  void syncBillingToPostgresIfConfigured();
  if (!isProd && !isServerlessRuntime()) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app2.use(vite.middlewares);
  } else if (!isServerlessRuntime()) {
    const distDir = import_path3.default.resolve(process.cwd(), "dist");
    app2.use(import_express.default.static(distDir));
    app2.get("*", (_req, res) => {
      res.sendFile(import_path3.default.join(distDir, "index.html"));
    });
  }
  return app2.listen(port, "0.0.0.0", () => {
    console.log(`ProjectForge AI server listening on port ${port}`);
  });
}
var isDirectExecution = !isVercelRuntime() && Boolean(process.argv[1]) && import_path3.default.resolve(process.argv[1]) === (0, import_node_url.fileURLToPath)(import_meta.url);
if (isDirectExecution) {
  startServer().catch((err) => {
    console.error("Failed to start ProjectForge AI server:", err);
    process.exit(1);
  });
}

// api/index.ts
var app = createApp();
var index_default = app;
