import { describe, expect, it } from "vitest";
import { iconIdForModel, initialForModel } from "../src/lib/model-icon";

describe("iconIdForModel", () => {
  it("maps model ids to a provider mark by prefix", () => {
    expect(iconIdForModel("gpt-4.1-mini")).toBe("openai");
    expect(iconIdForModel("gpt-5.4-nano")).toBe("openai");
    expect(iconIdForModel("o3-mini")).toBe("openai");
    expect(iconIdForModel("openai/gpt-4o")).toBe("openai");
    expect(iconIdForModel("claude-haiku-5-5")).toBe("anthropic");
    expect(iconIdForModel("anthropic/claude-haiku-5-5")).toBe("anthropic");
    expect(iconIdForModel("gemini-3.5-flash-lite")).toBe("gemini");
    expect(iconIdForModel("google/gemini-2.5-flash")).toBe("gemini");
    expect(iconIdForModel("meta-llama/llama-3.1-70b")).toBe("meta");
    expect(iconIdForModel("mistralai/mistral-large")).toBe("mistral");
    expect(iconIdForModel("mixtral-8x7b")).toBe("mistral");
    expect(iconIdForModel("deepseek/deepseek-chat")).toBe("deepseek");
    expect(iconIdForModel("grok-2")).toBe("grok");
    expect(iconIdForModel("x-ai/grok-2")).toBe("grok");
    expect(iconIdForModel("xai/grok-3")).toBe("grok");
    expect(iconIdForModel("openrouter/auto")).toBe("openrouter");
    expect(iconIdForModel("acme/custom-model")).toBeNull();
    expect(iconIdForModel("  ")).toBeNull();
  });

  it("uses a stable initial when the id is unknown", () => {
    const first = initialForModel("acme/custom-model", "Custom");
    const again = initialForModel("acme/custom-model", "Custom");
    expect(first.letter).toBe("C");
    expect(first).toEqual(again);
    expect(first.color).toMatch(/^#/);
  });
});
