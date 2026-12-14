import { GoogleGenAI, Type } from '@google/genai';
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

export interface AiSchemaGenerationResult {
  migrationName: string;
  explanation: string;
  sqlMigration: string;
  tables: GeneratedTableSpec[];
  isDestructive: boolean;
  destructiveStatements: string[];
}

export async function generateAiDatabaseSchema(params: {
  prompt: string;
  targetSchema: string;
  scopeName: string;
  existingTables: Array<{ name: string; schema: string; columns: Array<{ name: string; type: string }> }>;
}): Promise<AiSchemaGenerationResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw Object.assign(
      new Error('Gemini API key (GEMINI_API_KEY) is not configured on the server.'),
      { code: 'MISSING_API_KEY', status: 503, envVar: 'GEMINI_API_KEY' }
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

  const existingSummary = params.existingTables
    .map((t) => `${t.schema}.${t.name}(${t.columns.map((c) => `${c.name}:${c.type}`).join(', ')})`)
    .join('\n');

  const systemInstruction = [
    'You are the ProjectForge AI Database Architect specializing in PostgreSQL and Supabase schemas.',
    `Target database scope: "${params.scopeName}" (default schema: "${params.targetSchema}").`,
    'Design normalized PostgreSQL tables with explicit primary keys (uuid or bigint), foreign key references, unique constraints, sensible defaults, and Row Level Security enabled by default.',
    'Generate a clean, idempotent PostgreSQL SQL migration using CREATE SCHEMA IF NOT EXISTS, CREATE TABLE IF NOT EXISTS, foreign key REFERENCES, indexes, and ALTER TABLE ... ENABLE ROW LEVEL SECURITY.',
    'Keep identifiers snake_case and only use standard PostgreSQL types: uuid, text, varchar(255), integer, bigint, numeric, boolean, timestamptz, jsonb.',
    'If the user explicitly requests dropping/truncating/deleting tables or columns, include those statements in the SQL migration; otherwise prefer additive non-destructive migrations.',
    existingSummary ? `Existing tables in scope:\n${existingSummary}` : 'No existing tables yet.',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: params.prompt.trim(),
    config: {
      systemInstruction,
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

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    migrationName?: string;
    explanation?: string;
    sqlMigration?: string;
    tables?: GeneratedTableSpec[];
  };

  const sqlMigration = parsed.sqlMigration?.trim() || '';
  const safety = analyzeSqlSafety(sqlMigration);

  return {
    migrationName: parsed.migrationName?.trim() || `ai_migration_${Date.now()}`,
    explanation: parsed.explanation?.trim() || 'Generated database schema and SQL migration.',
    sqlMigration,
    tables: Array.isArray(parsed.tables) ? parsed.tables : [],
    isDestructive: safety.isDestructive,
    destructiveStatements: safety.destructiveStatements,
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
