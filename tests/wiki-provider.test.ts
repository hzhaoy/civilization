import { expect, test } from "bun:test";
import { requestWikiOutput, wikiProvider } from "../scripts/wiki-provider.ts";

const keys = { OPENAI_API_KEY: "mock-openai", GEMINI_API_KEY: "mock-gemini" };
const gemini = wikiProvider({ ...keys, WIKI_MODEL_PROVIDER: "gemini" });
const request = {
  model: gemini.model,
  input: [{ role: "system", content: "rules" }, { role: "user", content: "source" }],
  text: { format: { schema: { type: "object" } } },
};

test("provider selection respects explicit settings and cannot silently switch on failure", () => {
  expect(wikiProvider(keys).provider).toBe("openai");
  expect(wikiProvider({ ...keys, WIKI_MODEL_PROVIDER: "auto" }).provider).toBe("openai");
  expect(wikiProvider({ ...keys, WIKI_MODEL_PROVIDER: "auto", OPENAI_API_KEY: " " })).toEqual(gemini);
  expect(() => wikiProvider({ ...keys, WIKI_MODEL_PROVIDER: "unknown" })).toThrow("WIKI_MODEL_PROVIDER");
  expect(() => wikiProvider({ ...keys, WIKI_MODEL_PROVIDER: "gemini", GEMINI_API_KEY: "" })).toThrow("GEMINI_API_KEY");
  expect(() => wikiProvider({ ...keys, WIKI_MODEL_PROVIDER: "gemini", GEMINI_MODEL: "../other" })).toThrow("GEMINI_MODEL");
});

test("Gemini requests use only the right header, reject redirects and return numeric usage", async () => {
  let seen: Request | undefined;
  const result = await requestWikiOutput(request, gemini, async (url, init) => {
    seen = new Request(url, init);
    return Response.json({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"ok":true}' }] } }],
      usageMetadata: { totalTokenCount: 42, private: "ignored", thoughtsTokenCount: -1 },
    });
  });
  expect(seen?.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent");
  expect(seen?.redirect).toBe("error");
  expect(seen?.headers.get("x-goog-api-key")).toBe(keys.GEMINI_API_KEY);
  expect(seen?.headers.has("authorization")).toBeFalse();
  expect(await seen?.text()).not.toContain("mock-");
  expect(result).toEqual({ output: { ok: true }, usage: { totalTokenCount: 42 } });
});

test("Responses requests retain the custom base URL and only the OpenAI credential", async () => {
  const config = wikiProvider({ ...keys, OPENAI_BASE_URL: "https://example.org/v1/" });
  let seen: Request | undefined;
  const result = await requestWikiOutput({ store: false }, config, async (url, init) => {
    seen = new Request(url, init);
    return Response.json({ output_text: '{"ok":true}' });
  });
  expect(seen?.url).toBe("https://example.org/v1/responses");
  expect(seen?.headers.get("authorization")).toBe("Bearer " + keys.OPENAI_API_KEY);
  expect(seen?.headers.has("x-goog-api-key")).toBeFalse();
  expect(await seen?.json()).toEqual({ store: false });
  expect(result.output).toEqual({ ok: true });
});

test("transient errors back off, permanent errors stop, raw errors never escape", async () => {
  let calls = 0;
  const delays: number[] = [];
  const pause = async (delay: number) => { delays.push(delay); };
  const run = requestWikiOutput(request, gemini, async () => {
    calls++;
    if (calls === 1) return new Response("private", { status: 429, headers: { "retry-after": "5" } });
    return new Response("private", { status: 403 });
  }, pause);
  await expect(run).rejects.toThrow(/^gemini Wiki API failed: HTTP 403$/);
  expect(delays).toEqual([5000]);
  expect(calls).toBe(2);
  await expect(requestWikiOutput(request, gemini, async () => {
    throw new Error("sensitive transport details");
  }, pause)).rejects.toThrow(/^gemini Wiki API request failed or timed out$/);
  expect(delays).toEqual([5000, 1000, 2000]);
});
