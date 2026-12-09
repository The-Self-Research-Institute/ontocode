import { localStorage } from "../utils/appStorage";
import { getApiKey, initApiKeyStore, onApiKeyChange, setApiKey } from './assistantKeyStore';
import { getProviderModels, LlmProvider, PROVIDERS } from './llmModelCatalog';

export type { KnownModel, LlmProvider, RefreshModelsResult } from './llmModelCatalog';
export { getProviderModels, isLikelyPaidOnlyModel, refreshAvailableModels } from './llmModelCatalog';

const PROVIDER_STORAGE = 'ontocode_llm_provider';
const KEY_STORAGE = 'ontocode_llm_api_key';
const MODEL_STORAGE = 'ontocode_llm_model';
const DEFAULT_PROVIDER: LlmProvider = 'gemini';

export class LlmConfigError extends Error {}
export class LlmRequestError extends Error {}

export function getStoredProvider(): LlmProvider {
  try {
    const stored = localStorage.getItem(PROVIDER_STORAGE) as LlmProvider | null;
    return stored && stored in PROVIDERS ? stored : DEFAULT_PROVIDER;
  } catch {
    return DEFAULT_PROVIDER;
  }
}

export function setStoredProvider(provider: LlmProvider): void {
  try {
    if (provider in PROVIDERS) localStorage.setItem(PROVIDER_STORAGE, provider);
  } catch {
    /* ignore */
  }
}

export function getAvailableProviders(): Array<{ id: LlmProvider; label: string }> {
  return Object.entries(PROVIDERS).map(([id, cfg]) => ({
    id: id as LlmProvider,
    label: cfg.displayName,
  }));
}

export function ensureApiKeyLoaded(): Promise<void> {
  return initApiKeyStore(KEY_STORAGE);
}

export function getStoredApiKey(): string {
  void ensureApiKeyLoaded();
  return getApiKey();
}

export function setStoredApiKey(key: string): void {
  void setApiKey(key);
}

export function hasApiKey(): boolean {
  return getStoredApiKey().length > 0;
}

export const assistantKeyBridge = {
  get: (): string => getStoredApiKey(),
  set: (key: string): Promise<void> => setApiKey(key),
  onChange: (listener: () => void): (() => void) => onApiKeyChange(listener),
  ready: (): Promise<void> => ensureApiKeyLoaded(),
};

export function getStoredModel(): string {
  try {
    const provider = getStoredProvider();
    const stored = localStorage.getItem(MODEL_STORAGE);

    const isKnownModel = stored != null && getProviderModels(provider).some((m) => m.id === stored);
    return isKnownModel ? stored : "";
  } catch {
    return "";
  }
}

export function setStoredModel(model: string): void {
  try {
    if (model) localStorage.setItem(MODEL_STORAGE, model);
  } catch {
    /* ignore */
  }
}

const MAX_TOKENS_STORAGE = 'ontocode_llm_max_response_tokens';
export const DEFAULT_MAX_RESPONSE_TOKENS = 8192;
const MIN_MAX_RESPONSE_TOKENS = 512;
const MAX_MAX_RESPONSE_TOKENS = 32768;

const SHOW_LABEL_OVERLAY_STORAGE = 'ontocode_llm_show_label_overlay';

export function getStoredShowLabelOverlay(): boolean {
  try {
    const stored = localStorage.getItem(SHOW_LABEL_OVERLAY_STORAGE);
    if (stored === '0') return false;
    if (stored === '1') return true;
    return true;
  } catch {
    return true;
  }
}

export function setStoredShowLabelOverlay(value: boolean): void {
  try {
    localStorage.setItem(SHOW_LABEL_OVERLAY_STORAGE, value ? '1' : '0');
  } catch {
  }
}

export function getStoredMaxResponseTokens(): number {
  try {
    const stored = Number(localStorage.getItem(MAX_TOKENS_STORAGE));
    if (Number.isInteger(stored) && stored >= MIN_MAX_RESPONSE_TOKENS && stored <= MAX_MAX_RESPONSE_TOKENS) return stored;
    return DEFAULT_MAX_RESPONSE_TOKENS;
  } catch {
    return DEFAULT_MAX_RESPONSE_TOKENS;
  }
}

export function setStoredMaxResponseTokens(value: number): void {
  try {
    const clamped = Math.round(Math.min(MAX_MAX_RESPONSE_TOKENS, Math.max(MIN_MAX_RESPONSE_TOKENS, value)));
    localStorage.setItem(MAX_TOKENS_STORAGE, String(clamped));
  } catch {
  }
}

const SESSION_TOKEN_BUDGET_STORAGE = 'ontocode_llm_session_token_budget';
export const DEFAULT_SESSION_TOKEN_BUDGET = 8000;
export const MIN_SESSION_TOKEN_BUDGET = 2000;
export const MAX_SESSION_TOKEN_BUDGET = 50000;

export function getStoredSessionTokenBudget(): number {
  try {
    const stored = Number(localStorage.getItem(SESSION_TOKEN_BUDGET_STORAGE));
    if (Number.isInteger(stored) && stored >= MIN_SESSION_TOKEN_BUDGET && stored <= MAX_SESSION_TOKEN_BUDGET) {
      return stored;
    }
    return DEFAULT_SESSION_TOKEN_BUDGET;
  } catch {
    return DEFAULT_SESSION_TOKEN_BUDGET;
  }
}

export function setStoredSessionTokenBudget(value: number): number {
  const clamped = Math.round(Math.min(MAX_SESSION_TOKEN_BUDGET, Math.max(MIN_SESSION_TOKEN_BUDGET, value)));
  try {
    localStorage.setItem(SESSION_TOKEN_BUDGET_STORAGE, String(clamped));
  } catch {
  }
  return clamped;
}

const RETRIEVAL_ATTEMPTS_STORAGE = 'ontocode_llm_retrieval_attempts';
export const DEFAULT_RETRIEVAL_ATTEMPTS = 8;
const MIN_RETRIEVAL_ATTEMPTS = 2;
const MAX_RETRIEVAL_ATTEMPTS = 30;

export function getStoredRetrievalAttempts(): number {
  try {
    const stored = Number(localStorage.getItem(RETRIEVAL_ATTEMPTS_STORAGE));
    if (Number.isInteger(stored) && stored >= MIN_RETRIEVAL_ATTEMPTS && stored <= MAX_RETRIEVAL_ATTEMPTS) {
      return stored;
    }
    return DEFAULT_RETRIEVAL_ATTEMPTS;
  } catch {
    return DEFAULT_RETRIEVAL_ATTEMPTS;
  }
}

export function setStoredRetrievalAttempts(value: number): number {
  const clamped = Math.round(Math.min(MAX_RETRIEVAL_ATTEMPTS, Math.max(MIN_RETRIEVAL_ATTEMPTS, value)));
  try {
    localStorage.setItem(RETRIEVAL_ATTEMPTS_STORAGE, String(clamped));
  } catch {
  }
  return clamped;
}
