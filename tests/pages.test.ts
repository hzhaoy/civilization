import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
  expect(JSON.stringify(pages)).not.toMatch(/secrets\.|actions\/checkout/);
  const branch = pages.jobs.branch!;
  expect(branch.permissions).toEqual({ contents: "write", pages: "write" });
  expect(branch.if).toContain("needs.package.outputs.mode == 'branch'");
  expect(deploy.if).toContain("needs.package.outputs.mode == 'workflow'");
  expect(branch.steps.find((step) => step.uses?.startsWith("actions/download-artifact@"))).toEqual(fetch);
  expect(pages.jobs.live!.permissions).toEqual({});
  expect(deploy.steps.filter((step) => step.uses).map((step) => step.uses)).toEqual([
    expect.stringMatching(/^actions\/deploy-pages@[a-f\d]{40}$/),
  ]);
});
test("the branch publisher fast-forwards only verified files and recovers an interrupted build", () => {
  const root = mkdtempSync(join(tmpdir(), "pages-test-"));
  const remote = join(root, "example.git");
  const revision = "a".repeat(40);
  const env = {
    PATH: process.env.PATH, HOME: root, GIT_ALLOW_PROTOCOL: "file", GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null", GITHUB_SERVER_URL: "file://" + root, GITHUB_REPOSITORY: "example",
    GITHUB_OUTPUT: join(root, "output"), GITHUB_STEP_SUMMARY: join(root, "summary"), REVISION: revision,
  };
  const git = (...args: string[]) => execFileSync("git", args, { env, cwd: root, encoding: "utf8" }).trim();
  const head = () => git("-C", remote, "rev-parse", "gh-pages");
  // Use the actual workflow script with an isolated Git remote. Only the
  // Pages API, primary branch and waiting are simulated. No tokens are read.
  const publish = pages.jobs.branch!.steps.find((step) => step.id === "publish")!.run!;
  const mock = `
    gh() {
      case "$*" in
        "auth setup-git") ;;
        "api repos/example/git/ref/heads/main "*) echo "$MAIN" ;;
        "api repos/example/pages/builds/latest "*) cat "$HOME/status" ;;
        "api --method POST repos/example/pages/builds --silent")
          echo request >> "$HOME/attempts"
          if [[ "$OFFLINE" == yes ]]; then return 1; fi
          echo "$(git -C "$HOME/example.git" rev-parse gh-pages):built" > "$HOME/status" ;;
        "api repos/example/pages "*) echo "https://example.invalid/" ;;
        *) echo "unexpected API call" >&2; return 1 ;;
      esac
    }
    sleep() { return 0; }
  `;
  function run(text: string, main = revision, offline = false) {
    const cwd = mkdtempSync(join(root, "release-"));
    writeFileSync(join(cwd, "index.html"), text);
    writeFileSync(env.GITHUB_OUTPUT, "");
    return Bun.spawnSync(["bash", "-eo", "pipefail", "-c", mock + publish], {
      cwd, env: { ...env, MAIN: main, OFFLINE: offline ? "yes" : "no" },
    });
  }
  try {
    git("init", "-q", "-b", "gh-pages", remote);
    git("-C", remote, "config", "user.name", "Test");
    git("-C", remote, "config", "user.email", "test@example.invalid");
    writeFileSync(join(remote, ".nojekyll"), "");
    git("-C", remote, "add", ".nojekyll");
    git("-C", remote, "commit", "-qm", "Publish verified static reader from " + revision + " for GitHub Pages");
    git("-C", remote, "switch", "--quiet", "--detach");
    const first = head();
    writeFileSync(join(root, "status"), first + ":built");
    expect(run("old", "b".repeat(40)).exitCode).toBe(0);
    expect(head()).toBe(first);
    expect(run("new", revision, true).exitCode).not.toBe(0);
    const second = head();
    expect(second).not.toBe(first);
    expect(git("-C", remote, "rev-parse", "gh-pages^")).toBe(first);
    expect(git("-C", remote, "ls-tree", "--name-only", "gh-pages")).toBe(".nojekyll\nindex.html");
    expect(run("new").exitCode).toBe(0);
    expect(readFileSync(env.GITHUB_OUTPUT, "utf8")).toBe("url=https://example.invalid/\n");
    expect(run("new").exitCode).toBe(0);
    expect(head()).toBe(second);
    expect(readFileSync(join(root, "attempts"), "utf8")).toBe("request\nrequest\n");
    git("-C", remote, "switch", "--quiet", "gh-pages");
    git("-C", remote, "commit", "-q", "--allow-empty", "-m", "Manual changes");
    git("-C", remote, "switch", "--quiet", "--detach");
    const manual = head();
    expect(run("different").exitCode).not.toBe(0);
    expect(head()).toBe(manual);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
