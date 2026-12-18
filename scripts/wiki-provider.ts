import { parseGeminiResponse, toGeminiRequest } from "./wiki-gemini.ts";
import { extractStructuredOutput } from "./wiki-refinement.ts";

type Environment = Readonly<Record<string, string | undefined>>;
type Provider = "openai" | "gemini";
interface ProviderConfig {
  provider: Provider;
  model: string;
  key: string;
  url: string;
}

export function wikiProvider(env: Environment): ProviderConfig {
  const setting = env.WIKI_MODEL_PROVIDER?.trim() || "openai";
  // Only choose a key before the first request. Never fail over between providers.
  const provider = setting === "auto"
    ? (!env.OPENAI_API_KEY?.trim() && env.GEMINI_API_KEY?.trim() ? "gemini" : "openai")
    : setting;
  if (provider !== "openai" && provider !== "gemini") {
    throw new Error("WIKI_MODEL_PROVIDER must be openai, gemini or auto");
  }
  const gemini = provider === "gemini";
  const keyName = gemini ? "GEMINI_API_KEY" : "OPENAI_API_KEY";
  const key = env[keyName]?.trim();
  if (!key) throw new Error(`${keyName} is required for Wiki refinement`);
  const model = gemini
    ? env.GEMINI_MODEL?.trim() || "gemini-4-hydrogen"
    : env.OPENAI_MODEL?.trim() || "gpt-5.6";
  if (gemini && !/^gemini-[a-z0-9.-]+$/.test(model)) {
    throw new Error("GEMINI_MODEL must be a Gemini model ID without the models/ prefix");
  }
  if (!gemini && !/^[a-zA-Z0-9._:/-]+$/.test(model)) throw new Error("Invalid OPENAI_MODEL");
  const base = (env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/$/, "");
  const url = gemini
    ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
    : `${base}/responses`;
  return { provider, model, key, url };
}

export interface WikiResponse {
  output: unknown;
  usage: Record<string, number>;
}
type Transport = (url: string, init: RequestInit) => Promise<Response>;

export async function requestWikiOutput(
  request: Record<string, unknown>,
  config: ProviderConfig,
  send: Transport = fetch,
  pause: (ms: number) => Promise<void> = Bun.sleep,
): Promise<WikiResponse> {
  const { provider, key, url } = config;
  const gemini = provider === "gemini";
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (gemini) headers["x-goog-api-key"] = key;
  else headers.authorization = `Bearer ${key}`;
  const body = JSON.stringify(gemini ? toGeminiRequest(request) : request);

  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await send(url, {
        method: "POST", headers, body, redirect: "error", signal: AbortSignal.timeout(180_000),
      });
    } catch {
      if (attempt >= 2) throw new Error(`${provider} Wiki API request failed or timed out`);
      await pause(1_000 * 2 ** attempt);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if (attempt >= 2 || (response.status !== 429 && response.status < 500)) {
        throw new Error(`${provider} Wiki API failed: HTTP ${response.status}`);
      }
      const delay = Number(response.headers.get("retry-after")) * 1000;
      if (delay > 120_000) throw new Error(`${provider} rate limit exceeds retry window`);
      await pause(Math.max(1_000 * 2 ** attempt, delay || 0));
      continue;
    }

    // The response may contain sensitive prompts. Never log it or a parser's raw error.
    const payload: unknown = await response.json().catch(() => {
      throw new Error(`${provider} did not return a JSON response`);
    });
    if (!gemini) return { output: extractStructuredOutput(payload), usage: {} };
    const { output, usage } = parseGeminiResponse(payload);
    const counts: Record<string, number> = {};
    for (const field of ["promptTokenCount", "candidatesTokenCount", "thoughtsTokenCount", "totalTokenCount"]) {
      const n = usage[field];
      if (typeof n === "number" && Number.isSafeInteger(n) && n >= 0) counts[field] = n;
    }
    return { output, usage: counts };
  }
}
