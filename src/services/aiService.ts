import type { AIModelId, ChatAttachment, ChatMessage, Project } from '../types';

export interface AIPromptResult {
  assistantMessage: ChatMessage;
  updatedFile?: {
    path: string;
    content: string;
  };
}

/**
 * Modular AI Workspace Service.
 * Currently runs deterministic client-side preview responses so the UI remains
 * transparent until a live server-side Gemini/LLM API route is wired.
 */
export async function simulateWorkspacePrompt(params: {
  project: Project;
  prompt: string;
  modelId: AIModelId;
  attachments: ChatAttachment[];
}): Promise<AIPromptResult> {
  const { project, prompt, modelId, attachments } = params;

  // Brief realistic processing pause for loading state UX
  await new Promise((resolve) => setTimeout(resolve, 650));

  const targetFile = project.files[0];
  const normalized = prompt.toLowerCase();

  let summary =
    `Drafted a frontend preview update for "${project.name}" based on your prompt. Connect a live server-side AI endpoint in Settings to execute real multi-file code generation.`;
  let nextContent: string | undefined;

  if (normalized.includes('dark') || normalized.includes('theme') || normalized.includes('header')) {
    summary =
      `Updated \`${targetFile.path}\` layout header copy in the local editor buffer (sandbox preview mode). Connect the AI backend service to run full AST-aware edits.`;
    nextContent = targetFile.content.includes('Operating accounts')
      ? targetFile.content.replace(
          'Operating accounts & settlement approvals',
          'Real-time operating accounts, approvals & audit trail'
        )
      : `// Drafted via Frontend Sandbox (${modelId})\n${targetFile.content}`;
  } else if (normalized.includes('sql') || normalized.includes('database') || normalized.includes('table')) {
    summary =
      `Reviewed your schema request (${attachments.length} attachment${attachments.length === 1 ? '' : 's'}). Use the Database module to inspect tables or draft SQL queries against the local preview schema.`;
  }

  return {
    assistantMessage: {
      id: `msg_${Date.now()}`,
      role: 'assistant',
      modelId,
      timestamp: 'Just now',
      content: summary,
      changedFiles: nextContent ? [targetFile.path] : undefined,
      isSandboxSimulation: true,
    },
    updatedFile: nextContent
      ? {
          path: targetFile.path,
          content: nextContent,
        }
      : undefined,
  };
}
