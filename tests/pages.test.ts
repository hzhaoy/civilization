import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Job = {
  if?: string;
  uses?: string;
  needs?: string;
  permissions?: Record<string, string>;
  with?: Record<string, string>;
  steps: { id?: string; uses?: string; with?: Record<string, string>; run?: string }[];
};
function workflow(name: string) {
  const file = join(import.meta.dir, "../.github/workflows", name + ".yml");
  return Bun.YAML.parse(readFileSync(file, "utf8")) as {
    on: Record<string, unknown>;
    jobs: Record<string, Job>;
  };
}
const check = workflow("check");
const episodes = workflow("update-latest-episode");
const pages = workflow("pages");

test("only a successful main build or a new archive commit can publish a reader", () => {
  expect(Object.keys(pages.on)).toEqual(["workflow_call"]);
  expect(check.jobs.pages!.if).toContain("github.ref == 'refs/heads/main'");
  expect(check.jobs.pages!.if).toContain("github.event_name != 'pull_request'");
  expect(check.jobs.pages!.with!.revision).toBe("${{ github.sha }}");
  expect(episodes.jobs.pages!.if).toContain("needs.update.outputs.revision != ''");
  expect(episodes.jobs.pages!.with!.revision).toBe("${{ needs.update.outputs.revision }}");

  const commit = episodes.jobs.update!.steps.find((step) => step.id === "commit")!.run!;
  expect(commit).toMatch(/git diff --cached --quiet[\s\S]+exit 0[\s\S]+git push origin HEAD:main\s+echo "revision=\$\(git rev-parse HEAD\)" >> "\$GITHUB_OUTPUT"/);
  for (const [flow, producer] of [[check, "verify"], [episodes, "update"]] as const) {
    const call = flow.jobs.pages!;
    expect(call.needs).toBe(producer);
    expect(call.uses).toBe("./.github/workflows/pages.yml");
    expect(call.with!["reader-id"]).toBe("${{ needs." + producer + ".outputs.reader-id }}");
    const reader = flow.jobs[producer]!.steps.find((step) => step.id === "reader")!;
    expect(reader.with!.path).toBe("dist/*.*");
  }
});

test("the Pages publisher only accepts a same-run bundle and never checks out source", () => {
  const pack = pages.jobs.package!;
  const deploy = pages.jobs.deploy!;
  expect(pack.if).toContain("github.ref == 'refs/heads/main'");
  expect(pack.permissions).toEqual({ contents: "read", pages: "read" });
  expect(deploy.permissions).toEqual({ contents: "read", pages: "write", "id-token": "write" });
  expect(deploy.needs).toBe("package");
  const fetch = pack.steps.find((step) => step.uses?.startsWith("actions/download-artifact@"))!;
  expect(fetch.with!["artifact-ids"]).toBe("${{ inputs.reader-id }}");
  expect(fetch.with!["digest-mismatch"]).toBe("error");
  expect(fetch.with).not.toHaveProperty("run-id");
  expect(fetch.with).not.toHaveProperty("github-token");
  const upload = pack.steps.find((step) => step.uses?.startsWith("actions/upload-pages-artifact@"))!;
  expect(upload.with!.path).toBe(fetch.with!.path);
  expect(JSON.stringify(pages)).not.toMatch(/secrets\.|actions\/checkout|contents":"write/);
  expect(deploy.steps.filter((step) => step.uses).map((step) => step.uses)).toEqual([
    expect.stringMatching(/^actions\/deploy-pages@[a-f\d]{40}$/),
  ]);
});
