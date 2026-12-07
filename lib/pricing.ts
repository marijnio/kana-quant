import type { KanaModel } from "./types";

export interface ModelPricing {
  inputPerMillion: number;
  cachedInputPerMillion: number;
  outputPerMillion: number;
}

export const GEMINI_MODEL_PRICING: Record<KanaModel, ModelPricing> = {
  "gemini-4-hydrogen": {
    inputPerMillion: 1.5,
    cachedInputPerMillion: 0.075,
    outputPerMillion: 7.5,
  },
  "gemini-4-neon": {
    inputPerMillion: 3.0,
    cachedInputPerMillion: 0.15,
    outputPerMillion: 15.0,
  },
};

/**
 * Computes estimated USD cost for a Gemini API call using standard per-million rates.
 * Gemini's promptTokenCount includes cachedContentTokenCount, whereas candidatesTokenCount
 * and thoughtsTokenCount are billed separately at the output rate.
 */
export function calculateGeminiCostUsd(
  model: string,
  usage: {
    inputTokens: number;
    cachedInputTokens?: number | null;
    outputTokens: number;
    thoughtsTokens?: number | null;
  }
): number | null {
  const pricing = (GEMINI_MODEL_PRICING as Record<string, ModelPricing | undefined>)[model];
  if (!pricing) {
    return null;
  }

  const safeInput = Math.max(0, usage.inputTokens);
  const cached = Math.min(safeInput, Math.max(0, usage.cachedInputTokens ?? 0));
  const uncachedInput = safeInput - cached;
  const billableOutput =
    Math.max(0, usage.outputTokens) + Math.max(0, usage.thoughtsTokens ?? 0);

  const cost =
    (uncachedInput * pricing.inputPerMillion +
      cached * pricing.cachedInputPerMillion +
      billableOutput * pricing.outputPerMillion) /
    1_000_000;

  return Number(cost.toFixed(6));
}

export function formatUsdCost(costUsd: number): string {
  if (costUsd > 0 && costUsd < 0.01) {
    return `$${costUsd.toFixed(4)}`;
  }
  if (costUsd < 1) {
    return `$${costUsd.toFixed(3)}`;
  }
  return `$${costUsd.toFixed(2)}`;
}

export function formatTokenCount(tokens: number): string {
  if (tokens >= 1000) {
    return `${(tokens / 1000).toFixed(1)}k`;
  }
  return String(Math.round(tokens));
}
