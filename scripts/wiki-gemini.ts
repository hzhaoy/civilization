type ObjectMap = Record<string, unknown>;

function record(value: unknown): ObjectMap | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as ObjectMap : undefined;
}

// Keep the API schema small enough for Gemini's grammar compiler.
// The full semantic contract remains in the prompts and local validator.
function geminiSchema(value: unknown): unknown {
  const node = record(value);
  if (!node) return value;
  const { type, required, description, properties, items } = node;
  return {
    type,
    ...(Array.isArray(required) ? { required } : {}),
    ...(typeof description === "string" ? { description } : {}),
    ...(properties ? { properties: Object.fromEntries(
      Object.entries(record(properties) ?? {}).map(([key, child]) => [key, geminiSchema(child)]),
    ) } : {}),
    ...(items ? { items: geminiSchema(items) } : {}),
  };
}

export function toGeminiRequest(request: ObjectMap): ObjectMap {
  const messages = Array.isArray(request.input) ? request.input : [];
  const [system, user] = messages.map(record);
  const schema = record(record(request.text)?.format)?.schema;
  if (messages.length !== 2 || system?.role !== "system" || user?.role !== "user"
    || typeof system.content !== "string" || typeof user.content !== "string" || !record(schema)) {
    throw new Error("Invalid wiki refinement request for Gemini");
  }
  const query = record(record(request.text)?.format)?.name === "civilization_wiki_query";
  return {
    systemInstruction: { parts: [{ text: [
      system.content,
      query ? "请严格遵守下列 JSON Schema，使用单行纯文本和所给目录中的年份。" :
      "以下是本地严格校验的完整 JSON Schema。请遵守其中的长度、数量和枚举限制，尤其是所有综合补丁的 insights 必须包含 1 到 5 条；不得为了列出所有细节而超出上限。",
      JSON.stringify(schema),
    ].join("\n\n") }] },
    contents: [{ role: "user", parts: [{ text: user.content }] }],
    generationConfig: {
      maxOutputTokens: query ? 8_192 : 24_576,
      // Gemini 2.5 accepts a thinking budget, not Gemini 3+ thinking levels.
      ...(/^gemini-2\./.test(String(request.model))
        ? {} : { thinkingConfig: { thinkingLevel: "LOW" } }),
      responseMimeType: "application/json",
      responseJsonSchema: geminiSchema(schema),
    },
  };
}

export function parseGeminiResponse(value: unknown): { output: unknown; usage: ObjectMap } {
  const response = record(value);
  const candidates = response?.candidates;
  const candidate = Array.isArray(candidates) ? record(candidates[0]) : undefined;
  if (candidate?.finishReason !== "STOP") {
    const reason = candidate?.finishReason ?? record(response?.promptFeedback)?.blockReason ?? "unknown";
    const safeReason = typeof reason === "string" && /^[A-Z_]{2,40}$/.test(reason) ? reason : "unknown";
    throw new Error(`Gemini did not complete the Wiki response: ${safeReason}`);
  }
  const parts = record(candidate.content)?.parts;
  const text = Array.isArray(parts) ? parts.map(record)
    .filter((part) => part?.thought !== true && typeof part?.text === "string")
    .map((part) => part?.text).join("") : "";
  if (!text.trim()) throw new Error("Gemini did not return structured output text");
  try {
    return { output: JSON.parse(text), usage: record(response?.usageMetadata) ?? {} };
  } catch {
    throw new Error("Gemini structured output was not valid JSON");
  }
}
