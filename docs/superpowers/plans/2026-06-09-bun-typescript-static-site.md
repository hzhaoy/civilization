# Bun and TypeScript Static Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrate the existing static Civilization Journey reader from untyped Node/JavaScript scripts to a Bun-managed TypeScript build while preserving its content model, visual presentation, and browser behavior.

**Architecture:** Keep Markdown as the source of truth and keep deployment fully static. A typed Bun script compiles wiki Markdown into an ES module, while focused TypeScript browser modules provide data access, search, and DOM rendering; Bun bundles the existing HTML and CSS into `dist/`.

**Tech Stack:** Bun 1.3+, TypeScript, Bun test, browser DOM APIs, HTML, CSS

---

## File Structure

- `package.json` defines Bun scripts and development dependencies.
- `tsconfig.json` enables strict browser and Bun type checking without emitting files.
- `src/types.ts` owns the generated wiki-data contract.
- `src/search.ts` owns pure episode search and filtering behavior.
- `src/main.ts` owns browser state, event binding, and DOM rendering.
- `scripts/wiki-data.ts` owns Markdown parsing, validation, and normalized data creation.
- `scripts/build-wiki-data.ts` writes or checks the generated browser data module.
- `tests/wiki-data.test.ts` locks the content compiler contract.
- `tests/search.test.ts` locks browser-side filtering behavior.
- `data/wiki-data.ts` is generated and imported by the browser bundle.
- `index.html` loads the TypeScript module entry.

### Task 1: Establish the Bun TypeScript Quality Gate

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `tests/wiki-data.test.ts`

- [ ] Add a failing Bun test that imports `buildWikiData` from the not-yet-created `scripts/wiki-data.ts` and asserts the ten seed years, required five-step argument map, and generated raw source path.
- [ ] Run `bun test tests/wiki-data.test.ts` and confirm it fails because `scripts/wiki-data.ts` does not exist.
- [ ] Add `package.json` scripts for `dev`, `build:data`, `check:data`, `build`, `typecheck`, `test`, and `check`.
- [ ] Add strict `tsconfig.json` settings for Bun scripts and browser modules.
- [ ] Run `bun install` to create the lockfile and install TypeScript typings.

### Task 2: Convert the Wiki Compiler to Typed Bun Code

**Files:**
- Create: `scripts/wiki-data.ts`
- Create: `scripts/build-wiki-data.ts`
- Create: `src/types.ts`
- Generate: `data/wiki-data.ts`
- Delete: `scripts/build-wiki-data.mjs`
- Delete: `scripts/check-wiki-data-contract.mjs`
- Delete: `data/wiki-data.js`

- [ ] Move the current Markdown/frontmatter parsing and normalization behavior into exported typed functions in `scripts/wiki-data.ts`.
- [ ] Preserve all existing validation rules, generated paths, ordering, and program metadata.
- [ ] Generate `data/wiki-data.ts` as an ES module exporting `wikiData`.
- [ ] Run the focused Bun test and confirm it passes.
- [ ] Run `bun run build:data` followed by `bun run check:data`.

### Task 3: Extract and Test Search Behavior

**Files:**
- Create: `tests/search.test.ts`
- Create: `src/search.ts`

- [ ] Add failing tests for case-insensitive text search, theme filtering, and combined filtering.
- [ ] Run `bun test tests/search.test.ts` and confirm it fails because `src/search.ts` does not exist.
- [ ] Implement typed pure search helpers using the current searchable episode fields.
- [ ] Run the focused search tests and confirm they pass.

### Task 4: Migrate the Browser Entry to TypeScript

**Files:**
- Create: `src/main.ts`
- Modify: `index.html`
- Delete: `app.js`

- [ ] Move current rendering and interaction behavior into `src/main.ts`.
- [ ] Import generated `wikiData`, shared types, and search helpers instead of reading `window.CIV_WIKI_DATA`.
- [ ] Add typed required-element helpers and event-target narrowing so strict type checking passes without broad non-null assertions.
- [ ] Replace the two classic script tags with one `type="module"` entry for `src/main.ts`.
- [ ] Keep `styles.css` unchanged.

### Task 5: Verify the Static Output

**Files:**
- Modify: `knowledge/AGENTS.md`
- Modify: `.gitignore`

- [ ] Update maintenance commands from Node to Bun.
- [ ] Ignore generated `dist/` output.
- [ ] Run `bun run check` to execute data freshness, type checking, tests, and production build.
- [ ] Start the built static site locally and verify timeline selection, search, theme filtering, episode details, and entity drawer behavior in the browser.
- [ ] Review `git diff --check`, changed files, and the final diff for unintended visual or content changes.
