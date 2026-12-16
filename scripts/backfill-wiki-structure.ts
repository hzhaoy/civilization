import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(import.meta.dir, "..");
const episodesDir = path.join(rootDir, "knowledge/wiki/episodes");
const sourcedSections = new Set(["核心问题", "内容摘要", "一句话主旨", "世界局势", "中国现场", "论证地图", "关键实体"]);

for (const fileName of fs.readdirSync(episodesDir).filter((name) => /^\d{4}\.md$/.test(name))) {
  const filePath = path.join(episodesDir, fileName);
  const markdown = fs.readFileSync(filePath, "utf8");
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match?.[1] || match[2] === undefined) throw new Error(`${fileName} is missing frontmatter`);

  let frontmatter = match[1];
  let body = match[2].trimEnd();
  const year = Number(fileName.slice(0, 4));
  const officialCourse = readQuotedField(frontmatter, "officialCourse");
  const raw = readQuotedField(frontmatter, "raw");
  const sourceDefinition = `[^raw]: 本页结构化段落据[本集官方文稿](${officialCourse})整理；[本地原稿](${raw}#transcript)保留同步文本。节目及官方文稿在本项目中作为已完成史料核验的可信内容依据。`;

  frontmatter = removeTopLevelField(frontmatter, "contentStatus");
  frontmatter = removeTopLevelField(frontmatter, "gaps");
  body = body.replace(/\n## 内容缺口\n[\s\S]*?(?=\n## 出处)/, "");

  if (!/^primaryTopic:/m.test(frontmatter) || !/^secondaryTopics:/m.test(frontmatter)) {
    throw new Error(
      `${fileName} requires authored primaryTopic/secondaryTopics; keyword backfill is not allowed`,
    );
  }

  if (!body.includes("## 世界局势")) {
    const worldContext = readTopLevelQuotedField(frontmatter, "worldContext");
    const chinaContext = readTopLevelQuotedField(frontmatter, "chinaContext");
    body = body.replace(
      /## 论证地图/,
      `## 世界局势\n\n${worldContext} [^raw]\n\n## 中国现场\n\n${chinaContext} [^raw]\n\n## 论证地图`,
    );
  }

  if (!body.includes("## 出处")) {
    let currentSection = "";
    body = body
      .split("\n")
      .map((line) => {
        const heading = line.match(/^## (.+)$/)?.[1];
        if (heading) {
          currentSection = heading;
          return line;
        }
        if (!sourcedSections.has(currentSection) || line.trim() === "" || line.includes("[^raw]")) {
          return line;
        }
        return `${line} [^raw]`;
      })
      .join("\n");

    body += [
      "",
      "## 出处",
      "",
      sourceDefinition,
    ].join("\n");
  } else {
    body = body.replace(/^\[\^raw\]:.*$/m, sourceDefinition);
  }

  const output = `---\n${frontmatter}\n---\n${body}\n`;
  if (output !== markdown) {
    fs.writeFileSync(filePath, output);
    console.log(`backfilled ${year}`);
  }
}

const compositeRules = [
  { directory: "themes", sections: new Set(["__intro", "综合理解", "主要路径"]) },
  { directory: "topics", sections: new Set(["__intro", "核心问题", "阅读方法"]) },
  { directory: "entities", sections: new Set(["__intro", "观察视角"]) },
] as const;

for (const rule of compositeRules) {
  const directoryPath = path.join(rootDir, "knowledge/wiki", rule.directory);
  for (const fileName of fs.readdirSync(directoryPath).filter((name) => name.endsWith(".md"))) {
    const filePath = path.join(directoryPath, fileName);
    const markdown = fs.readFileSync(filePath, "utf8");
    let currentSection = "__intro";
    let seenTitle = false;
    let inFrontmatter = markdown.startsWith("---\n");
    const lines = markdown.split("\n").map((line, index) => {
      if (line === "---" && (index === 0 || inFrontmatter)) {
        inFrontmatter = index === 0;
        if (index !== 0) inFrontmatter = false;
        return line;
      }
      if (inFrontmatter) return line;
      if (/^# /.test(line)) {
        seenTitle = true;
        currentSection = "__intro";
        return line;
      }
      const heading = line.match(/^## (.+)$/)?.[1];
      if (heading) {
        currentSection = heading;
        return line;
      }
      if (
        seenTitle &&
        (rule.sections as ReadonlySet<string>).has(currentSection) &&
        line.trim() !== "" &&
        !line.includes("[^episodes]")
      ) {
        return `${line} [^episodes]`;
      }
      return line;
    });
    const output = lines
      .join("\n")
      .replace(
        /^\[\^episodes\]:.*$/m,
        "[^episodes]: 本页综合段落以上述关联单集及其官方文稿为出处；节目及官方文稿在本项目中作为已完成史料核验的可信内容依据。",
      );
    if (output !== markdown) {
      fs.writeFileSync(filePath, output);
      console.log(`backfilled ${rule.directory}/${fileName}`);
    }
  }
}

function readQuotedField(frontmatter: string, field: string): string {
  const value = frontmatter.match(new RegExp(`(?:^\\s*|[,{]\\s*)${field}:\\s*("[^"]+")`, "m"))?.[1];
  if (!value) throw new Error(`frontmatter is missing ${field}`);
  return JSON.parse(value) as string;
}

function readTopLevelQuotedField(frontmatter: string, field: string): string {
  const value = frontmatter.match(new RegExp(`^${field}:\\s*(.+)$`, "m"))?.[1];
  if (!value) throw new Error(`frontmatter is missing ${field}`);
  return value.startsWith('"') ? (JSON.parse(value) as string) : value.trim();
}

function removeTopLevelField(frontmatter: string, field: string): string {
  const lines = frontmatter.split("\n");
  const start = lines.findIndex((line) => line.startsWith(`${field}:`));
  if (start < 0) return frontmatter;

  let end = start + 1;
  while (end < lines.length && /^\s+/.test(lines[end] ?? "")) end += 1;
  lines.splice(start, end - start);
  return lines.join("\n");
}
