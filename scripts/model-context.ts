import type { WikiCompoundingContextInput } from "./wiki-refinement.ts";
import { entityDefinitions } from "./wiki-taxonomy.ts";

// Send the previous synthesis and its citations, not the site's Markdown
// navigation, protected markers, frontmatter or generated footnotes.
export function modelContext(context: WikiCompoundingContextInput) {
  const { registered = entityDefinitions, ...input } = context;
  const pages = Object.fromEntries(Object.entries(context.pages).map(([name, page]) => {
    const block = page.match(/<!-- COMPOUND-SYNTHESIS:START -->([\s\S]*?)<!-- COMPOUND-SYNTHESIS:END -->/)?.[1];
    const lines = (block ?? page).trim().split("\n").map((line) => line.trim())
      .filter((line) => line && !line.startsWith("<!--"));
    const entries = lines.map((line) => {
      const [body, citation = ""] = line.split(/（依据：|关联单集：/);
      const relatedYears = [...citation.matchAll(/\[\[(\d{4})\]\]/g)].map((match) => Number(match[1]));
      const text = (body ?? "").replace(/^-\s+/, "")
        .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, id, label) => label ?? id)
        .replaceAll("[^episodes]", "").trim();
      const issue = text.match(/^\*\*(.+?)\*\*：(.+)$/);
      return issue ? { title: issue[1], detail: issue[2], relatedYears } : { text, relatedYears };
    });
    return [name, entries] as const;
  }));
  return {
    ...input,
    pages,
    entityTypes: Object.fromEntries(registered.map(({ name, type, aliases }) => [name, [type, ...aliases]])),
  };
}
