import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetApiKeyStoreForTests } from "../services/assistantKeyStore";
import {
  getProviderModels,
  getStoredMaxResponseTokens,
  getStoredSessionTokenBudget,
  getStoredRetrievalAttempts,
  isLikelyPaidOnlyModel,
  refreshAvailableModels,
  setStoredApiKey,
  setStoredMaxResponseTokens,
  setStoredSessionTokenBudget,
  setStoredRetrievalAttempts,
} from "../services/LlmInsightsService";
import { getApiKey } from "../services/assistantKeyStore";

let fetchMock: ReturnType<typeof vi.fn>;

function reply(status: number, body: unknown = {}) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetApiKeyStoreForTests(null);
  fetchMock = vi.fn(async () => reply(500));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetApiKeyStoreForTests(null);
});

describe("refreshAvailableModels", () => {
  it("orders Gemini flash, then pro, then budget, then other families", async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, {
        models: [
          { name: "models/gemini-2.5-flash-lite", displayName: "Lite", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemma-3-small", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemma-3", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-2.5-pro", displayName: "Pro", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-3.5-flash", displayName: "Flash", supportedGenerationMethods: ["generateContent"] },
          { name: "models/aqa", supportedGenerationMethods: ["embedContent"] },
          { supportedGenerationMethods: ["generateContent"] },
        ],
      }),
    );

    const result = await refreshAvailableModels("gemini", "k");

    expect(result.live).toBe(true);
    expect(result.models.map((m) => m.id)).toEqual([
      "gemini-3.5-flash",
      "gemini-2.5-pro",
      "gemini-2.5-flash-lite",
      "gemma-3",
      "gemma-3-small",
    ]);
    expect(result.models[3].label).toBe("gemma-3");
    expect(getProviderModels("gemini")).toEqual(result.models);
  });

  it("puts budget Claude models after the flagship ones", async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, { data: [{ id: "claude-mini-1" }, { id: "claude-opus-9", display_name: "Opus 9" }, { id: "" }] }),
    );

    const result = await refreshAvailableModels("claude", "k");

    expect(result.models).toEqual([
      { id: "claude-opus-9", label: "Opus 9" },
      { id: "claude-mini-1", label: "claude-mini-1" },
    ]);
  });

  it("keeps only OpenAI chat models", async () => {
    fetchMock.mockResolvedValueOnce(
      reply(200, {
        data: [
          { id: "gpt-5.6-nano" },
          { id: "gpt-5.6-sol" },
          { id: "gpt-4o-audio-preview" },
          { id: "text-embedding-3-large" },
          { id: "dall-e-3" },
          { id: "gpt-4o-realtime" },
        ],
      }),
    );

    const result = await refreshAvailableModels("openai", "sk");

    expect(fetchMock).toHaveBeenCalledWith("https://api.openai.com/v1/models", {
      headers: { Authorization: "Bearer sk" },
    });
    expect(result.models.map((m) => m.id)).toEqual(["gpt-5.6-sol", "gpt-5.6-nano"]);
  });

  it("returns nothing on an HTTP error, bad JSON or a network failure — never a guessed model", async () => {
    fetchMock.mockResolvedValueOnce(reply(401));
    expect(await refreshAvailableModels("claude", "k")).toEqual({ models: [], live: false });

    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => Promise.reject(new Error("bad")) });
    expect((await refreshAvailableModels("openai", "k")).live).toBe(false);

    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    expect((await refreshAvailableModels("gemini", "k")).live).toBe(false);
    expect(getProviderModels("gemini")).toEqual([]);
  });

  it("ignores a stale or corrupt model cache, returning nothing rather than a guessed model", async () => {
    localStorage.setItem(
      "ontocode_llm_models_cache",
      JSON.stringify({ claude: { fetchedAt: Date.now() - 13 * 60 * 60 * 1000, models: [{ id: "old", label: "Old" }] } }),
    );
    expect(getProviderModels("claude")).toEqual([]);
    localStorage.setItem("ontocode_llm_models_cache", "{not json");
    expect(getProviderModels("claude")).toEqual([]);
  });
});

describe("model helpers", () => {
  it("flags Gemini pro models as paid-only", () => {
    expect(isLikelyPaidOnlyModel("gemini", "gemini-2.5-pro")).toBe(true);
    expect(isLikelyPaidOnlyModel("gemini", "gemini-2.5-pro-preview")).toBe(true);
    expect(isLikelyPaidOnlyModel("gemini", "gemini-2.5-flash")).toBe(false);
    expect(isLikelyPaidOnlyModel("claude", "claude-pro")).toBe(false);
  });

  it("clamps and rounds the max response tokens", () => {
    expect(getStoredMaxResponseTokens()).toBe(8192);
    setStoredMaxResponseTokens(100);
    expect(getStoredMaxResponseTokens()).toBe(512);
    setStoredMaxResponseTokens(1_000_000);
    expect(getStoredMaxResponseTokens()).toBe(32768);
    setStoredMaxResponseTokens(2048.4);
    expect(getStoredMaxResponseTokens()).toBe(2048);
    localStorage.setItem("ontocode_llm_max_response_tokens", "1000.5");
    expect(getStoredMaxResponseTokens()).toBe(8192);
  });

  it("clamps and rounds the session token budget", () => {
    expect(getStoredSessionTokenBudget()).toBe(8000);
    expect(setStoredSessionTokenBudget(100)).toBe(2000);
    expect(getStoredSessionTokenBudget()).toBe(2000);
    expect(setStoredSessionTokenBudget(1_000_000)).toBe(50000);
    expect(getStoredSessionTokenBudget()).toBe(50000);
    expect(setStoredSessionTokenBudget(5000.4)).toBe(5000);
    expect(getStoredSessionTokenBudget()).toBe(5000);
    localStorage.setItem("ontocode_llm_session_token_budget", "1000.5");
    expect(getStoredSessionTokenBudget()).toBe(8000);
  });

  it("clamps and rounds the retrieval attempts cap", () => {
    expect(getStoredRetrievalAttempts()).toBe(8);
    expect(setStoredRetrievalAttempts(0)).toBe(2);
    expect(getStoredRetrievalAttempts()).toBe(2);
    expect(setStoredRetrievalAttempts(100)).toBe(30);
    expect(getStoredRetrievalAttempts()).toBe(30);
    expect(setStoredRetrievalAttempts(5.6)).toBe(6);
    expect(getStoredRetrievalAttempts()).toBe(6);
    localStorage.setItem("ontocode_llm_retrieval_attempts", "1000.5");
    expect(getStoredRetrievalAttempts()).toBe(8);
  });

  it("writes the key through to the key store", async () => {
    setStoredApiKey("  sk-new ");
    expect(getApiKey()).toBe("sk-new");
  });
});
