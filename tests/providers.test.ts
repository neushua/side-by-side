import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { streamAnthropic } from "../src/lib/providers/anthropic";
import { streamGemini } from "../src/lib/providers/gemini";
import { openAiTokenField, streamOpenAI } from "../src/lib/providers/openai";
import { streamOpenRouter } from "../src/lib/providers/openrouter";
import { ProviderRequestError } from "../src/lib/providers/http";
import type { StreamParams, Usage } from "../src/lib/types";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function sse(chunks: string[], status = 200, contentType = "text/event-stream"): Response {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        controller.close();
      },
    }),
    { status, headers: { "content-type": contentType } },
  );
}

function params(apiKey: string, model: string, extra: Partial<StreamParams> = {}): {
  request: StreamParams;
  text: () => string;
  usages: Usage[];
} {
  let text = "";
  const usages: Usage[] = [];
  const request: StreamParams = {
    apiKey,
    model,
    prompt: "Hello",
    maxTokens: 120,
    onText: (delta) => {
      text += delta;
    },
    onUsage: (usage) => usages.push(usage),
    ...extra,
  };
  return { request, text: () => text, usages };
}

function call(): { url: string; init: RequestInit } {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return { url, init };
}

function headers(): Record<string, string> {
  return call().init.headers as Record<string, string>;
}

function body(): Record<string, unknown> {
  return JSON.parse(String(call().init.body)) as Record<string, unknown>;
}

describe("provider adapters", () => {
  it("does not call fetch or log when the key is missing", async () => {
    const spies = ["log", "info", "debug", "warn", "error"].map((method) =>
      vi.spyOn(console, method as "log").mockImplementation(() => undefined),
    );
    const { request } = params("   ", "gpt-4.1-mini");
    await expect(streamOpenAI(request)).rejects.toMatchObject({ kind: "missing_key" });
    await expect(streamAnthropic(request)).rejects.toMatchObject({ kind: "missing_key" });
    await expect(streamGemini(request)).rejects.toMatchObject({ kind: "missing_key" });
    await expect(streamOpenRouter(request)).rejects.toMatchObject({ kind: "missing_key" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(spies.flatMap((spy) => spy.mock.calls).join(" ")).not.toContain("sk-");
  });

  it("streams OpenAI deltas, usage, and the bearer token without logging the key", async () => {
    const apiKey = "sk-test-secret-value";
    const spies = ["log", "info", "debug", "warn", "error"].map((method) =>
      vi.spyOn(console, method as "log").mockImplementation(() => undefined),
    );
    const first = 'data: {"choices":[{"delta":{"content":"Hel';
    const second = 'lo"}}]}\n\n';
    const third = `data: ${JSON.stringify({
      choices: [{ delta: { content: [{ type: "text", text: " there" }] } }],
      usage: { prompt_tokens: 11, completion_tokens: 4 },
    })}\n\ndata: [DONE]\n\n`;
    fetchMock.mockResolvedValue(sse([first, second, third]));
    const { request, text, usages } = params(apiKey, "gpt-4.1-mini");
    await streamOpenAI(request);
    expect(text()).toBe("Hello there");
    expect(usages.at(-1)).toEqual({ inputTokens: 11, outputTokens: 4 });
    expect(call().url).toBe("https://api.openai.com/v1/chat/completions");
    expect(headers().Authorization).toBe(`Bearer ${apiKey}`);
    expect(body()).toMatchObject({
      model: "gpt-4.1-mini",
      stream: true,
      max_tokens: 120,
      stream_options: { include_usage: true },
    });
    expect(body().max_completion_tokens).toBeUndefined();
    expect(spies.flatMap((spy) => spy.mock.calls).join(" ")).not.toContain(apiKey);
  });

  it("uses max_completion_tokens for GPT-5 and o-series ids", () => {
    expect(openAiTokenField("gpt-4.1-mini")).toBe("max_tokens");
    expect(openAiTokenField("gpt-5.4-nano")).toBe("max_completion_tokens");
    expect(openAiTokenField("o3")).toBe("max_completion_tokens");
  });

  it("reads a non-streaming OpenAI JSON body", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "Plain reply" } }],
          usage: { prompt_tokens: 3, completion_tokens: 2 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    const { request, text, usages } = params("sk-test-secret-value", "gpt-5.4-nano");
    await streamOpenAI(request);
    expect(text()).toBe("Plain reply");
    expect(usages[0]).toEqual({ inputTokens: 3, outputTokens: 2 });
    expect(body().max_completion_tokens).toBe(120);
  });

  it("classifies an echoed OpenAI key as invalid and redacts it", async () => {
    const apiKey = "sk-test-secret-value";
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { message: `Incorrect API key: ${apiKey}` } }), { status: 401 }),
    );
    const { request } = params(apiKey, "gpt-4.1-mini");
    let caught: unknown;
    try {
      await streamOpenAI(request);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ProviderRequestError);
    expect(caught).toMatchObject({ kind: "invalid_key", status: 401 });
    expect((caught as ProviderRequestError).message).not.toContain(apiKey);
    expect((caught as ProviderRequestError).message).toContain("[key]");
  });

  it("maps OpenAI rate limits and network failures", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "Slow down" } }), { status: 429 }),
    );
    const limited = params("sk-test-secret-value", "gpt-4.1-mini");
    await expect(streamOpenAI(limited.request)).rejects.toMatchObject({ kind: "rate_limit" });

    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(streamOpenAI(limited.request)).rejects.toMatchObject({ kind: "network" });

    fetchMock.mockRejectedValueOnce(new DOMException("Aborted", "AbortError"));
    await expect(streamOpenAI(limited.request)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("sends Anthropic's browser header and reads text plus usage", async () => {
    const apiKey = "sk-ant-secret-value";
    const events = [
      `event: message_start\r\ndata: ${JSON.stringify({
        type: "message_start",
        message: { usage: { input_tokens: 12, output_tokens: 1 } },
      })}\r\n\r\n`,
      `event: content_block_delta\ndata: ${JSON.stringify({
        type: "content_block_delta",
        delta: { type: "text_delta", text: "Hi" },
      })}\n\n`,
      `event: content_block_delta\ndata: ${JSON.stringify({
        type: "content_block_delta",
        delta: { type: "thinking_delta", thinking: "hidden" },
      })}\n\n`,
      `event: message_delta\ndata: ${JSON.stringify({
        type: "message_delta",
        delta: { stop_reason: "end_turn" },
        usage: { output_tokens: 6 },
      })}\n\n`,
    ];
    fetchMock.mockResolvedValue(sse(events));
    const { request, text, usages } = params(apiKey, "claude-haiku-5-5");
    await streamAnthropic(request);
    expect(text()).toBe("Hi");
    expect(usages[0]?.inputTokens).toBe(12);
    expect(usages.at(-1)?.outputTokens).toBe(6);
    expect(call().url).toBe("https://api.anthropic.com/v1/messages");
    expect(headers()["x-api-key"]).toBe(apiKey);
    expect(headers()["anthropic-version"]).toBe("2026-10-21");
    expect(headers()["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(body()).toEqual({
      model: "claude-haiku-5-5",
      max_tokens: 120,
      stream: true,
      messages: [{ role: "user", content: "Hello" }],
    });
  });

  it("maps Anthropic overload, HTTP 529, and organization CORS blocks", async () => {
    fetchMock.mockResolvedValueOnce(
      sse([
        `event: error\ndata: ${JSON.stringify({
          type: "error",
          error: { type: "overloaded_error", message: "Overloaded" },
        })}\n\n`,
      ]),
    );
    const { request } = params("sk-ant-secret-value", "claude-haiku-5-5");
    await expect(streamAnthropic(request)).rejects.toMatchObject({ kind: "rate_limit" });

    fetchMock.mockResolvedValueOnce(new Response("busy", { status: 529 }));
    await expect(streamAnthropic(request)).rejects.toMatchObject({ kind: "rate_limit", status: 529 });

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          type: "error",
          error: { type: "authentication_error", message: "CORS requests are not allowed for this Organization" },
        }),
        { status: 401 },
      ),
    );
    try {
      await streamAnthropic(request);
      throw new Error("expected the CORS block to reject");
    } catch (error) {
      expect(error).toMatchObject({ kind: "invalid_key" });
      expect((error as ProviderRequestError).message).toContain("does not allow direct browser calls");
      expect((error as ProviderRequestError).message).not.toContain("sk-ant");
    }
  });

  it("streams Gemini text, skips thoughts, and keeps the key out of the URL", async () => {
    const apiKey = "AIzaSecretValue123456";
    const payload = {
      candidates: [{ content: { parts: [{ text: "think", thought: true }, { text: "Answer" }] } }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 3, totalTokenCount: 18 },
    };
    fetchMock.mockResolvedValue(sse([`data: ${JSON.stringify(payload)}\n\n`]));
    const { request, text, usages } = params(apiKey, "models/gemini-3.5-flash-lite");
    await streamGemini(request);
    expect(text()).toBe("Answer");
    expect(usages[0]).toEqual({ inputTokens: 10, outputTokens: 8 });
    expect(call().url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse",
    );
    expect(call().url).not.toContain(apiKey);
    expect(headers()["x-goog-api-key"]).toBe(apiKey);
    expect(body()).toMatchObject({ generationConfig: { maxOutputTokens: 120 } });
  });

  it("maps a Gemini 429", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Quota exceeded" } }), { status: 429 }),
    );
    const { request } = params("AIzaSecretValue123456", "gemini-3.5-flash-lite");
    await expect(streamGemini(request)).rejects.toMatchObject({ kind: "rate_limit" });
  });

  it("calls OpenRouter with the app title and max_tokens", async () => {
    fetchMock.mockResolvedValue(
      sse([`data: ${JSON.stringify({ choices: [{ delta: { content: "Routed" } }] })}\n\n`, "data: [DONE]\n\n"]),
    );
    const { request, text } = params("sk-or-secret-value", "openai/gpt-5.4-nano");
    await streamOpenRouter(request);
    expect(text()).toBe("Routed");
    expect(call().url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(headers().Authorization).toBe("Bearer sk-or-secret-value");
    expect(headers()["X-OpenRouter-Title"]).toBe("Neushua Studio");
    expect(body().max_tokens).toBe(120);
    expect(body().max_completion_tokens).toBeUndefined();
  });
});
