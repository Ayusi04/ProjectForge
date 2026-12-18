import type { AIModelOption, ChatMessage } from '../../types';

const PROVIDER_DISPLAY_NAMES: Record<string, string> = {
  gemini: 'Google Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
};

export interface ResolvedMessageMetadata {
  modelName?: string;
  providerLabel?: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  creditsUsed?: number;
  isEstimated: boolean;
  hasUsageMetrics: boolean;
}

/**
 * Extracts only genuinely available metadata from a ChatMessage (either live SSE
 * usage or Supabase-hydrated row metrics). Never fabricates unavailable values.
 */
export function extractMessageMetadata(
  msg: ChatMessage,
  models: AIModelOption[]
): ResolvedMessageMetadata {
  const matchedModel = msg.modelId ? models.find((m) => m.id === msg.modelId) : undefined;
  const modelName = matchedModel?.name ?? msg.modelId ?? undefined;

  const rawProvider = matchedModel?.provider ?? msg.providerId;
  const providerLabel =
    matchedModel?.providerLabel ??
    (rawProvider
      ? PROVIDER_DISPLAY_NAMES[rawProvider.toLowerCase()] ?? rawProvider
      : undefined);

  const rawIn = msg.usage?.inputTokens ?? msg.tokensInput;
  const rawOut = msg.usage?.outputTokens ?? msg.tokensOutput;
  const inputTokens = typeof rawIn === 'number' && rawIn > 0 ? rawIn : undefined;
  const outputTokens = typeof rawOut === 'number' && rawOut > 0 ? rawOut : undefined;

  const rawTotal =
    msg.usage?.totalTokens ??
    (inputTokens !== undefined || outputTokens !== undefined
      ? (inputTokens ?? 0) + (outputTokens ?? 0)
      : undefined);
  const totalTokens = typeof rawTotal === 'number' && rawTotal > 0 ? rawTotal : undefined;

  const rawCredits = msg.usage?.creditsUsed ?? msg.creditsUsed;
  const creditsUsed =
    typeof rawCredits === 'number' && Number.isFinite(rawCredits) && rawCredits > 0
      ? rawCredits
      : undefined;

  const isEstimated = msg.usage?.source === 'estimated';
  const hasUsageMetrics =
    inputTokens !== undefined ||
    outputTokens !== undefined ||
    totalTokens !== undefined ||
    creditsUsed !== undefined;

  return {
    modelName,
    providerLabel,
    inputTokens,
    outputTokens,
    totalTokens,
    creditsUsed,
    isEstimated,
    hasUsageMetrics,
  };
}

/**
 * Determines whether a keyboard event inside the chat composer should submit
 * the message. Enter sends; Shift+Enter inserts a newline; IME composition is ignored.
 */
export function shouldSubmitComposerKeyDown(event: {
  key: string;
  shiftKey: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  isComposing?: boolean;
}): boolean {
  if (event.isComposing) return false;
  if (event.key !== 'Enter') return false;
  if (event.shiftKey || event.altKey) return false;
  return true;
}

/**
 * Computes remaining whole seconds until a rate-limit reset timestamp.
 */
export function computeRemainingCountdownSeconds(
  rateLimitResetAt?: number,
  nowMs = Date.now()
): number {
  if (typeof rateLimitResetAt !== 'number' || !Number.isFinite(rateLimitResetAt)) {
    return 0;
  }
  return Math.max(0, Math.ceil((rateLimitResetAt - nowMs) / 1000));
}

export interface ErrorPresentation {
  title: string;
  category: 'provider' | 'rate_limit' | 'quota' | 'auth' | 'generic';
  guidance?: string;
}

export function getErrorPresentation(msg: ChatMessage): ErrorPresentation {
  const code = msg.errorCode;
  if (code === 'PROVIDER_NOT_CONFIGURED' || code === 'MISSING_API_KEY') {
    return {
      title: 'Provider Not Configured',
      category: 'provider',
      guidance: msg.envVarHint
        ? `Configure ${msg.envVarHint} on the server, or switch to the default Gemini model.`
        : 'Switch to a configured provider or add the server API key.',
    };
  }
  if (
    code === 'AI_RATE_LIMIT_EXCEEDED' ||
    code === 'RATE_LIMIT_EXCEEDED' ||
    code === 'PROVIDER_RATE_LIMITED'
  ) {
    return {
      title: 'Rate Limit Reached',
      category: 'rate_limit',
      guidance: 'Too many requests were sent in a short window. Wait for the countdown to retry safely.',
    };
  }
  if (
    code === 'INSUFFICIENT_CREDITS' ||
    code === 'USAGE_LIMIT_EXCEEDED' ||
    code === 'PLAN_MODEL_RESTRICTED' ||
    code === 'PLAN_PROVIDER_RESTRICTED'
  ) {
    return {
      title: 'Plan Quota or Model Restriction',
      category: 'quota',
      guidance: 'Upgrade your plan or select a model included in your current tier.',
    };
  }
  if (code === 'AUTH_REQUIRED' || code === 'INVALID_TOKEN' || code === 'UNAUTHORIZED') {
    return {
      title: 'Authentication Required',
      category: 'auth',
      guidance: 'Your session may have expired. Refresh or sign in again to continue.',
    };
  }
  return {
    title: 'Generation Error',
    category: 'generic',
    guidance: msg.retryable
      ? 'This appears to be a temporary interruption. You can safely retry the request.'
      : undefined,
  };
}
