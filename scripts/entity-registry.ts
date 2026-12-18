import type { EntityDefinition, EntityDefinitionType } from "./wiki-taxonomy.ts";

export const promotionFile = "knowledge/wiki/entity-promotions.json";
export type PromotionEntry = Pick<EntityDefinition, "name" | "type" | "summary" | "lens">;

const types = new Set(["人物", "地点", "制度", "事件"]);
const normalized = (name: string) => name.normalize("NFKC").toLowerCase();

// Entity names become Markdown filenames and link targets. Never accept a
// directory, a hidden file, a second type at an occupied path or a known alias.
export function validateNewNames(
  entries: readonly { type: string; name: string }[], existing: readonly EntityDefinition[],
) {
  const files = new Set(existing.map((item) => normalized(item.name)));
  const aliases = new Set(existing.flatMap(({ type, aliases }) => aliases.map((a) => type + ":" + normalized(a))));
  for (const { name, type } of entries) {
    if (typeof name !== "string" || !types.has(type) ||
        !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ·（）、()—-]{1,55}$/u.test(name) ||
        name.trim() !== name || !/\p{Script=Han}/u.test(name)) {
      throw new Error("Invalid promotion name or type. Review the entity manually.");
    }
    const key = normalized(name);
    if (files.has(key) || aliases.has(type + ":" + key)) {
      throw new Error("Entity page or alias already registered for " + name);
    }
    files.add(key);
  }
}

export function promotionText(value: unknown, minimum: number, maximum: number): string {
  if (typeof value !== "string" || value.trim() !== value || [...value].length < minimum ||
      [...value].length > maximum || !/\p{Script=Han}/u.test(value) ||
      /[\p{C}\p{Zl}\p{Zp}<>\[\]{}*#_|\\]|https?:|待补充|待精编|待核验|（依据：/iu.test(value)) {
    throw new Error("Expected plain Chinese text for the new entity page");
  }
  return value;
}

export function readPromotionEntries(value: unknown, registered: readonly EntityDefinition[]): EntityDefinition[] {
  if (!Array.isArray(value)) throw new Error("Invalid entity registry");
  const entries = value.map((item) => {
    if (!item || typeof item !== "object" || Object.keys(item).sort().join(",") !== "lens,name,summary,type") {
      throw new Error("Unexpected fields in the entity registry");
    }
    return {
      type: item.type as EntityDefinitionType, name: item.name as string, aliases: [],
      summary: promotionText(item.summary, 12, 120), lens: promotionText(item.lens, 12, 120),
    };
  });
  validateNewNames(entries, registered);
  return entries;
}
