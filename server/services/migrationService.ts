import { GoogleGenAI, Type } from '@google/genai';
import { getSharedGeminiClient } from '../aiProviders.ts';
import { analyzeSqlSafety } from './sqlService.ts';
import { getSupabasePgPool } from './supabaseService.ts';

export interface GeneratedColumnSpec {
  name: string;
  type: string;
  nullable: boolean;
  isPrimary?: boolean;
  unique?: boolean;
  defaultValue?: string;
  referencesTable?: string;
  referencesColumn?: string;
  onDelete?: 'CASCADE' | 'SET NULL' | 'RESTRICT';
}

export interface GeneratedTableSpec {
  name: string;
  schema: string;
  rlsEnabled: boolean;
  columns: GeneratedColumnSpec[];
}

export interface AiSchemaUsageMetadata {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  source: 'provider' | 'estimated';
  inputChars: number;
  outputChars: number;
}

export interface AiSchemaGenerationResult {
  migrationName: string;
  explanation: string;
  sqlMigration: string;
  tables: GeneratedTableSpec[];
  isDestructive: boolean;
  destructiveStatements: string[];
  usage: AiSchemaUsageMetadata;
}

export class AiSchemaGenerationParseError extends Error {
  readonly code: 'AI_SCHEMA_TRUNCATED_JSON' | 'AI_SCHEMA_INVALID_JSON';
  readonly status: number;
  readonly usage: AiSchemaUsageMetadata;
  readonly truncated: boolean;

  constructor(params: {
    message: string;
    code: 'AI_SCHEMA_TRUNCATED_JSON' | 'AI_SCHEMA_INVALID_JSON';
    status?: number;
    usage: AiSchemaUsageMetadata;
    truncated: boolean;
    cause?: unknown;
  }) {
    super(params.message, params.cause !== undefined ? { cause: params.cause } : undefined);
    this.name = 'AiSchemaGenerationParseError';
    this.code = params.code;
    this.status = params.status ?? 502;
    this.usage = params.usage;
    this.truncated = params.truncated;
  }
}

export const DB_SCHEMA_AI_MODEL_ID = 'gemini-4-hydrogen';
export const DB_SCHEMA_AI_PROVIDER_ID = 'gemini';

export function buildDbSchemaSystemInstruction(params: {
  targetSchema: string;
  scopeName: string;
  existingTables: Array<{ name: string; schema: string; columns: Array<{ name: string; type: string }> }>;
}): string {
  const existingSummary = params.existingTables
    .map((t) => `${t.schema}.${t.name}(${t.columns.map((c) => `${c.name}:${c.type}`).join(', ')})`)
    .join('\n');

  return [
    'You are the ProjectForge AI Database Architect specializing in PostgreSQL and Supabase schemas.',
    `Target database scope: "${params.scopeName}" (default schema: "${params.targetSchema}").`,
    'Design normalized PostgreSQL tables with explicit primary keys (uuid or bigint), foreign key references, unique constraints, sensible defaults, and Row Level Security enabled by default.',
    'Generate a clean, idempotent PostgreSQL SQL migration using CREATE SCHEMA IF NOT EXISTS, CREATE TABLE IF NOT EXISTS, foreign key REFERENCES, indexes, and ALTER TABLE ... ENABLE ROW LEVEL SECURITY.',
    'Keep identifiers snake_case and only use standard PostgreSQL types: uuid, text, varchar(255), integer, bigint, numeric, boolean, timestamptz, jsonb.',
    'If the user explicitly requests dropping/truncating/deleting tables or columns, include those statements in the SQL migration; otherwise prefer additive non-destructive migrations.',
    existingSummary ? `Existing tables in scope:\n${existingSummary}` : 'No existing tables yet.',
  ].join('\n');
}

export function buildDbSchemaPromptInputChars(params: {
  prompt: string;
  targetSchema: string;
  scopeName: string;
  existingTables: Array<{ name: string; schema: string; columns: Array<{ name: string; type: string }> }>;
}): number {
  const systemInstruction = buildDbSchemaSystemInstruction(params);
  return systemInstruction.length + params.prompt.trim().length;
}

function extractDbSchemaUsage(params: {
  rawMeta?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  } | null;
  inputChars: number;
  outputChars: number;
}): AiSchemaUsageMetadata {
  const { rawMeta, inputChars, outputChars } = params;
  const hasProviderMeta =
    rawMeta &&
    (typeof rawMeta.promptTokenCount === 'number' ||
      typeof rawMeta.candidatesTokenCount === 'number' ||
      typeof rawMeta.totalTokenCount === 'number');

  if (hasProviderMeta && rawMeta) {
    const inputTokens = Math.max(0, Math.floor(rawMeta.promptTokenCount ?? 0));
    const outputTokens = Math.max(0, Math.floor(rawMeta.candidatesTokenCount ?? 0));
    const totalTokens = Math.max(
      1,
      inputTokens + outputTokens,
      Math.floor(rawMeta.totalTokenCount ?? 0)
    );
    return {
      inputTokens,
      outputTokens,
      totalTokens,
      source: 'provider',
      inputChars,
      outputChars,
    };
  }

  const inputTokens = Math.max(1, Math.ceil(inputChars / 4));
  const outputTokens = Math.max(0, Math.ceil(outputChars / 4));
  return {
    inputTokens,
    outputTokens,
    totalTokens: Math.max(25, inputTokens + outputTokens),
    source: 'estimated',
    inputChars,
    outputChars,
  };
}

export async function generateAiDatabaseSchema(params: {
  prompt: string;
  targetSchema: string;
  scopeName: string;
  existingTables: Array<{ name: string; schema: string; columns: Array<{ name: string; type: string }> }>;
  maxOutputTokens?: number;
  signal?: AbortSignal;
  geminiModelsOverride?: Pick<GoogleGenAI, 'models'>;
}): Promise<AiSchemaGenerationResult> {
  if (!params.geminiModelsOverride) {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw Object.assign(
        new Error('Gemini API key (GEMINI_API_KEY) is not configured on the server.'),
        { code: 'MISSING_API_KEY', status: 503, envVar: 'GEMINI_API_KEY' }
      );
    }
  }

  const ai = params.geminiModelsOverride ?? getSharedGeminiClient();
  const trimmedPrompt = params.prompt.trim();
  const systemInstruction = buildDbSchemaSystemInstruction({
    targetSchema: params.targetSchema,
    scopeName: params.scopeName,
    existingTables: params.existingTables,
  });

  const response = await ai.models.generateContent({
    model: DB_SCHEMA_AI_MODEL_ID,
    contents: trimmedPrompt,
    config: {
      systemInstruction,
      // Note: @google/genai GenerateContentConfig.abortSignal cancels the client HTTP await only;
      // server-side model execution in Gemini may still incur token usage if already in flight.
      ...(params.signal ? { abortSignal: params.signal } : {}),
      ...(typeof params.maxOutputTokens === 'number' && params.maxOutputTokens > 0
        ? { maxOutputTokens: Math.max(256, Math.floor(params.maxOutputTokens)) }
        : {}),
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          migrationName: { type: Type.STRING, description: 'Short snake_case migration identifier' },
          explanation: { type: Type.STRING, description: 'Clear 2-4 sentence explanation of tables and relationships' },
          sqlMigration: { type: Type.STRING, description: 'Complete PostgreSQL SQL migration script' },
          tables: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                schema: { type: Type.STRING },
                rlsEnabled: { type: Type.BOOLEAN },
                columns: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      type: { type: Type.STRING },
                      nullable: { type: Type.BOOLEAN },
                      isPrimary: { type: Type.BOOLEAN },
                      unique: { type: Type.BOOLEAN },
                      defaultValue: { type: Type.STRING },
                      referencesTable: { type: Type.STRING },
                      referencesColumn: { type: Type.STRING },
                    },
                    required: ['name', 'type', 'nullable'],
                  },
                },
              },
              required: ['name', 'schema', 'rlsEnabled', 'columns'],
            },
          },
        },
        required: ['migrationName', 'explanation', 'sqlMigration', 'tables'],
      },
    },
  });

  // Capture provider usage BEFORE JSON parsing so truncated or malformed outputs still settle consumed usage.
  const rawText = (response.text ?? '').trim();
  const inputChars = systemInstruction.length + trimmedPrompt.length;
  const outputChars = rawText.length;
  const usage = extractDbSchemaUsage({
    rawMeta: response.usageMetadata,
    inputChars,
    outputChars,
  });

  let parsed: {
    migrationName?: string;
    explanation?: string;
    sqlMigration?: string;
    tables?: GeneratedTableSpec[];
  } = {};

  if (rawText.length > 0) {
    try {
      const rawParsed: unknown = JSON.parse(rawText);
      if (!rawParsed || typeof rawParsed !== 'object' || Array.isArray(rawParsed)) {
        throw new Error('Schema response JSON must be an object.');
      }
      parsed = rawParsed as typeof parsed;
    } catch (parseErr) {
      const finishReason = String(
        (response as { candidates?: Array<{ finishReason?: unknown }> }).candidates?.[0]?.finishReason ?? ''
      ).toUpperCase();
      const isTruncated =
        finishReason === 'MAX_TOKENS' ||
        (rawText.startsWith('{') && !rawText.endsWith('}'));
      throw new AiSchemaGenerationParseError({
        message: isTruncated
          ? 'AI schema generation output was truncated before valid JSON completed. Retry with a narrower prompt.'
          : 'AI schema generation returned malformed JSON.',
        code: isTruncated ? 'AI_SCHEMA_TRUNCATED_JSON' : 'AI_SCHEMA_INVALID_JSON',
        status: 502,
        usage,
        truncated: isTruncated,
        cause: parseErr,
      });
    }
  }

  const sqlMigration = parsed.sqlMigration?.trim() || '';
  const safety = analyzeSqlSafety(sqlMigration);

  return {
    migrationName: parsed.migrationName?.trim() || `ai_migration_${Date.now()}`,
    explanation: parsed.explanation?.trim() || 'Generated database schema and SQL migration.',
    sqlMigration,
    tables: Array.isArray(parsed.tables) ? parsed.tables : [],
    isDestructive: safety.isDestructive,
    destructiveStatements: safety.destructiveStatements,
    usage,
  };
}

export async function applyLiveMigration(params: {
  name: string;
  sql: string;
  approvedDestructive: boolean;
}) {
  const safety = analyzeSqlSafety(params.sql);
  if (safety.isDestructive && !params.approvedDestructive) {
    throw Object.assign(
      new Error(
        `Explicit approval required before running destructive migration statements (${safety.destructiveStatements.join(', ')}).`
      ),
      {
        code: 'DESTRUCTIVE_APPROVAL_REQUIRED',
        status: 409,
        destructiveStatements: safety.destructiveStatements,
      }
    );
  }

  const pool = getSupabasePgPool();
  const client = await pool.connect();
  const startedAt = Date.now();

  try {
    await client.query('BEGIN');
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
      'INSERT INTO public._projectforge_migrations (name, sql_checksum) VALUES ($1, md5($2))',
      [params.name.slice(0, 120), params.sql]
    );
    await client.query('COMMIT');
    return {
      applied: true,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
