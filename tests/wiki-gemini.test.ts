import { expect, test } from "bun:test";
import { parseGeminiResponse, toGeminiRequest } from "../scripts/wiki-gemini.ts";

test("adapts the prompts and schema without mutating the OpenAI request", () => {
  const schema = { type: "object", properties: { list: { type: "array", uniqueItems: true, maxItems: 2 } }, additionalProperties: false };
  const request = {
    input: [{ role: "system", content: "rules" }, { role: "user", content: "transcript" }],
    text: { format: { schema } },
  };
  expect(toGeminiRequest(request)).toEqual({
    systemInstruction: { parts: [{ text: expect.stringContaining(JSON.stringify(schema)) }] },
    contents: [{ role: "user", parts: [{ text: "transcript" }] }],
    generationConfig: { maxOutputTokens: 24_576, thinkingConfig: { thinkingLevel: "LOW" }, responseMimeType: "application/json",
      responseJsonSchema: { type: "object", properties: { list: { type: "array" } } } },
  });
  expect(schema.properties.list.uniqueItems).toBe(true);
});

test("extracts successful non-thought JSON and usage", () => {
  expect(parseGeminiResponse({
    candidates: [{ finishReason: "STOP", content: { parts: [
      { thought: true, text: "ignore" }, { text: '{"ok":' }, { text: "true}" },
    ] } }],
    usageMetadata: { totalTokenCount: 42 },
  })).toEqual({ output: { ok: true }, usage: { totalTokenCount: 42 } });
});

test("rejects blocked, truncated, empty and malformed output", () => {
  expect(() => parseGeminiResponse({ promptFeedback: { blockReason: "SAFETY" } })).toThrow("SAFETY");
  for (const [reason, input, error] of [
    ["MAX_TOKENS", "{}", "MAX_TOKENS"],
    ["STOP", "", "did not return structured output"],
    ["STOP", "{", "not valid JSON"],
  ]) {
    expect(() => parseGeminiResponse({
      candidates: [{ finishReason: reason, content: { parts: [{ text: input }] } }],
    })).toThrow(error);
  }
});
