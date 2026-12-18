import type { Entity } from "./types.ts";
import { normalizeSearch } from "./search.ts";

export function createEntityIndex(entities: readonly Entity[]) {
  const byId = new Map<string, Entity>();
  const byYear = new Map<number, Entity[]>();
  const byType = new Map<string, Entity[]>();
  const names = new Map<Entity, string>();
  const key = (type: string, name: string) => type + ":" + name;
  for (const entity of entities) {
    byId.set(key(entity.type, entity.name), entity);
    const group = byType.get(entity.type) ?? [];
    group.push(entity);
    byType.set(entity.type, group);
    names.set(entity, normalizeSearch([entity.name, ...entity.aliases ?? []].join(" ")));
    for (const year of entity.years) {
      const entries = byYear.get(year) ?? [];
      entries.push(entity);
      byYear.set(year, entries);
    }
  }
  const collator = new Intl.Collator("zh-CN");
  return {
    get(type: string, name: string) { return byId.get(key(type, name)); },
    group(type: string, query: string) {
      const term = normalizeSearch(query);
      const group = byType.get(type) ?? [];
      return term ? group.filter((entity) => names.get(entity)!.includes(term)) : group;
    },
    related(subject: Entity) {
      const linked = new Map<Entity, number[]>();
      for (const year of subject.years) {
        for (const other of byYear.get(year) ?? []) {
          if (subject === other) continue;
          const years = linked.get(other) ?? [];
          years.push(year);
          linked.set(other, years);
        }
      }
      return [...linked].map(([entity, years]) => ({ name: entity.name, type: entity.type, years }))
        .sort((a, b) => b.years.length - a.years.length || collator.compare(a.name, b.name));
    },
  };
}
