import type { DatabaseColumn, DatabaseTable } from '../types';
import { authorizedFetch, requestDestructiveChallenge } from './authClientService';

export interface AiGeneratedSchemaProposal {
  ok: boolean;
  migrationName?: string;
  explanation?: string;
  sqlMigration?: string;
  tables?: Array<{
    name: string;
    schema: string;
    rlsEnabled: boolean;
    columns: DatabaseColumn[];
  }>;
  isDestructive?: boolean;
  destructiveStatements?: string[];
  error?: string;
  code?: string;
  envVar?: string;
}

export async function generateAiSchemaMigration(params: {
  prompt: string;
  targetSchema: string;
  scopeName: string;
  existingTables: DatabaseTable[];
}): Promise<AiGeneratedSchemaProposal> {
  try {
    const res = await authorizedFetch('/api/database/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: params.prompt,
        targetSchema: params.targetSchema,
        scopeName: params.scopeName,
        existingTables: params.existingTables.map((t) => ({
          name: t.name,
          schema: t.schema,
          columns: t.columns.map((c) => ({ name: c.name, type: c.type })),
        })),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as AiGeneratedSchemaProposal;
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || `AI schema generation failed (${res.status})`,
        code: data.code,
        envVar: data.envVar,
      };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error calling AI database assistant.',
    };
  }
}

export async function applyLiveDatabaseMigration(params: {
  name: string;
  sql: string;
  approvedDestructive: boolean;
}): Promise<{
  ok: boolean;
  durationMs?: number;
  error?: string;
  code?: string;
  destructiveStatements?: string[];
}> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.approvedDestructive) {
      const challenge = await requestDestructiveChallenge('migrations.apply', params.sql.trim());
      if (!challenge.ok || !challenge.challengeToken) {
        return {
          ok: false,
          error: challenge.error || 'Could not obtain confirmation challenge.',
          code: challenge.code || 'DESTRUCTIVE_APPROVAL_REQUIRED',
        };
      }
      headers['X-Destructive-Confirmation'] = challenge.challengeToken;
    }

    const res = await authorizedFetch('/api/database/migrations/apply', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: params.name, sql: params.sql }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      durationMs?: number;
      error?: string;
      code?: string;
      destructiveStatements?: string[];
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || `Migration execution failed (${res.status})`,
        code: data.code,
        destructiveStatements: data.destructiveStatements,
      };
    }
    return { ok: true, durationMs: data.durationMs };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error applying database migration.',
    };
  }
}
