// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// The logic that lives in workflow files, run rather than read: a workflow's
// shell and conditions are otherwise first exercised on GitHub, where a guard
// that never fires looks the same as one with nothing to report.

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { FINDINGS } from "../scripts/lib/exitCodes.mjs";

const ROOT = resolve(__dirname, "..");

interface Step { name: string; run: string; text: string }

const source = (file: string) => readFileSync(join(ROOT, ".github/workflows", file), "utf8");

/** A key's value from a workflow fragment: inline, or its indented block. */
function value(text: string, key: string): string {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => new RegExp(`^\\s*(- )?${key}:`).test(l));
  if (at < 0) return "";
  const inline = lines[at].slice(lines[at].indexOf(`${key}:`) + key.length + 1).trim();
  if (!/^[|>]-?$/.test(inline)) return inline;
  const indent = lines[at].indexOf(`${key}:`);
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((l) => l.trim() !== "" && l.search(/\S/) <= indent);
  const block = end < 0 ? rest : rest.slice(0, end);
  const margin = Math.min(...block.filter((l) => l.trim()).map((l) => l.search(/\S/)));
  return block.map((l) => l.slice(margin)).join("\n");
}

/** One job's text, from its name to the next job's. */
function job(file: string, name: string): string {
  const jobs = source(file).split(/^jobs:$/m)[1];
  const found = jobs.split(/^(?= {2}[\w-]+:$)/m).find((j) => j.startsWith(`  ${name}:`));
  if (!found) throw new Error(`${file} has no job "${name}"`);
  return found;
}

const steps = (text: string): Step[] =>
  text.split(/^(?= {6}- )/m).slice(1).map((step) => ({
    name: value(step, "name"), run: value(step, "run"), text: step,
  }));

let dir: string;
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), "workflow-guards-")); });
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

/** Runs a step's script the way Actions does: bash, stopping on errors. */
const bash = (script: string, env: Record<string, string> = {}) =>
  spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
    encoding: "utf8",
    env: { NODE_ENV: "test", PATH: process.env.PATH ?? "", ...env },
  });

describe("scheduled checks tell findings from a crash", () => {
  const checks = [
    "calendar-check.yml", "deploy-drift.yml", "promotion-freshness.yml",
    "readme-freshness.yml", "source-check.yml",
  ].flatMap((file) =>
    steps(source(file))
      .filter((s) => s.run.includes("code=$?") && !s.run.includes("--stale"))
      .map((s) => ({ file, name: s.name, run: s.run })),
  );

  /** Runs the step with node, npx and git stubbed, the checker exiting `code`. */
  const runWith = (script: string, code: number) => {
    const bin = join(dir, `bin-${code}`);
    mkdirSync(bin, { recursive: true });
    for (const [cmd, exit] of [["node", code], ["npx", code], ["git", 0]] as const) {
      writeFileSync(join(bin, cmd), `#!/bin/sh\nexit ${exit}\n`);
      chmodSync(join(bin, cmd), 0o755);
    }
    return bash(script, { PATH: `${bin}:/usr/bin:/bin`, GITHUB_STEP_SUMMARY: join(dir, "summary") });
  };

  it("covers every one of them", () => {
    expect(checks.map((s) => s.file).sort()).toEqual([
      "calendar-check.yml", "deploy-drift.yml", "promotion-freshness.yml",
      "promotion-freshness.yml", "readme-freshness.yml", "source-check.yml",
    ]);
  });

  it.each(checks)("$file: $name", ({ run }) => {
    expect(runWith(run, 0).status).toBe(0);

    const found = runWith(run, FINDINGS);
    expect(found.status).toBe(0);
    expect(found.stdout).toMatch(/::(warning|notice)::/);

    // 1 is what node and npx exit with when the checker never ran.
    for (const code of [1, 2, 127]) {
      const crashed = runWith(run, code);
      expect(crashed.status, `exit ${code}`).toBe(code);
      expect(crashed.stdout).toContain("::error::");
    }
  });
});

describe("spam guard's audience", () => {
  const condition = value(job("spam-guard.yml", "triage"), "if");

  /** Evaluates the workflow expression, whose operators are also JavaScript's. */
  const runs = (event: object) =>
    new Function("github", "contains", "fromJSON", `return Boolean(${condition.replaceAll("github.event.", "github.event?.").replace(/\.(comment|issue|sender)\./g, ".$1?.")})`)(
      { event, repository_owner: "owner" },
      (list: string[], item: string) => list.includes(item),
      JSON.parse,
    ) as boolean;

  const by = (login: string, association: string, type = "User") => ({
    sender: { login, type },
    comment: { author_association: association },
  });
  const ownersThread = { issue: { author_association: "OWNER" } };
  const outsidersThread = { issue: { author_association: "NONE" } };

  it("checks an outsider's comment on the owner's thread", () => {
    expect(runs({ ...ownersThread, ...by("stranger", "NONE") })).toBe(true);
    expect(runs({ ...ownersThread, ...by("returning", "CONTRIBUTOR") })).toBe(true);
  });

  it("checks an outsider's comment and issue anywhere else", () => {
    expect(runs({ ...outsidersThread, ...by("stranger", "NONE") })).toBe(true);
    expect(runs({ ...outsidersThread, sender: { login: "stranger", type: "User" } })).toBe(true);
  });

  it("leaves the owner, collaborators and installed apps alone", () => {
    expect(runs({ ...outsidersThread, ...by("owner", "OWNER") })).toBe(false);
    expect(runs({ ...outsidersThread, ...by("helper", "COLLABORATOR") })).toBe(false);
    expect(runs({ ...ownersThread, ...by("claude[bot]", "NONE", "Bot") })).toBe(false);
    expect(runs({ ...ownersThread, sender: { login: "owner", type: "User" } })).toBe(false);
  });
});

describe("branch name check", () => {
  const [step] = steps(job("pr-title.yml", "branch"));
  const accepts = (branch: string) => bash(step.run, { BRANCH: branch }).status === 0;

  it.each([
    "fix/th-ng-reporting-urls", "docs/calendar-promote-2026-10-25", "ci/audit",
    "threat-intel/2026-12-20",
  ])("accepts %s", (branch) => expect(accepts(branch)).toBe(true));

  it.each([
    "claude/festive-gates-71dvz0", "main", "fix", "fix/", "Fix/auth", "fix/Auth-Bug",
    "fix/auth_bug", "fix/auth--bug", "config/licensing", "threat-intel/probe",
    "fix/a/b", "xfix/a", "fix/a\nb", "fix/$(id)",
  ])("rejects %j", (branch) => expect(accepts(branch)).toBe(false));

  it("never interpolates the branch name into the script", () => {
    expect(step.run).not.toContain("${{");
  });
});

describe("CI covers what ships", () => {
  const ci = steps(job("ci.yml", "test"));
  const at = (match: string) => ci.findIndex((s) => s.run.includes(match));

  it("requires the extension build before its bundle test", () => {
    const test = at("extensionBundle.test.ts");
    expect(at("npm run ext")).toBeGreaterThan(-1);
    expect(at("npm run ext")).toBeLessThan(test);
    expect(value(ci[test].text, "VERIGUARD_REQUIRE_BUILT")).toBe("extensionBundle");
  });

  it("typechecks the inbound worker", () => {
    expect(ci.some((s) => s.name === "Inbound worker typecheck" && s.run === "npm run typecheck")).toBe(true);
  });
});

describe("every commit on main is checked", () => {
  /** The concurrency group a run lands in, resolving the expressions it uses. */
  const group = (file: string, event: string, ref: string, sha: string) =>
    value(source(file), "group").replace(/\$\{\{(.+?)\}\}/g, (_, expr: string) =>
      new Function("github", `return ${expr.replace(/==/g, "===")}`)({
        workflow: "w", event_name: event, ref, sha,
      }));

  it.each(["ci.yml", "licensing.yml"])("%s cancels only a PR's replaced run", (file) => {
    const main = "refs/heads/main";
    expect(group(file, "push", main, "a")).not.toBe(group(file, "push", main, "b"));
    const pr = "refs/pull/1/merge";
    expect(group(file, "pull_request", pr, "a")).toBe(group(file, "pull_request", pr, "b"));
    expect(group(file, "pull_request", pr, "a")).not.toBe(group(file, "pull_request", "refs/pull/2/merge", "a"));
    expect(value(source(file), "cancel-in-progress")).toBe("true");
  });
});

describe("check-sources --stale --since", () => {
  let repo: string;
  const registry = (updated: string, name: string, comment = "") =>
    `${comment}version: 1\nupdated: ${updated}\ntiers:\n  1:\n    - domain: a.test\n      name: ${name}\n      url: https://a.test\nbrands:\nindicators:\n`;

  // Without the developer's own git settings, such as commit or tag signing.
  const isolated = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, stdio: "pipe", env: isolated });
  const commit = (text: string, date: string) => {
    writeFileSync(join(repo, "docs/threat-intel/sources.yml"), text);
    git("add", "-A");
    execFileSync("git", ["commit", "-qm", "x"], {
      cwd: repo,
      stdio: "pipe",
      env: {
        ...isolated,
        GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.test",
        GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.test",
        GIT_AUTHOR_DATE: `${date}T12:00:00Z`, GIT_COMMITTER_DATE: `${date}T12:00:00Z`,
      },
    });
  };
  const check = (since: string) =>
    spawnSync(process.execPath, ["scripts/check-sources.mjs", "--stale", "--since", since], {
      cwd: repo, encoding: "utf8",
    });

  beforeAll(() => {
    repo = join(dir, "repo");
    mkdirSync(join(repo, "docs/threat-intel"), { recursive: true });
    cpSync(join(ROOT, "scripts/check-sources.mjs"), join(repo, "scripts/check-sources.mjs"));
    cpSync(join(ROOT, "scripts/lib"), join(repo, "scripts/lib"), { recursive: true });
    git("init", "-q", "-b", "main");
    commit(registry("2026-09-01", "A"), "2026-09-01");
    git("tag", "base");
  });

  const onBranch = (text: string) => {
    git("checkout", "-q", "-B", "topic", "base");
    commit(text, "2026-09-05");
    return check("base");
  };

  it("fails a content change that leaves the date behind", () => {
    expect(onBranch(registry("2026-09-01", "B")).status).toBe(FINDINGS);
  });

  it("passes a content change with its date", () => {
    expect(onBranch(registry("2026-09-05", "B")).status).toBe(0);
  });

  it("passes a comment-only change", () => {
    expect(onBranch(registry("2026-09-01", "A", "# reflowed\n")).status).toBe(0);
  });

  it("passes a dated content change followed by a later comment edit", () => {
    onBranch(registry("2026-09-05", "B"));
    commit(registry("2026-09-05", "B", "# reflowed\n"), "2026-09-09");
    expect(check("base").status).toBe(0);
  });

  it("ignores what the base branch changed after this one left it", () => {
    onBranch(registry("2026-09-01", "A", "# reflowed\n"));
    git("checkout", "-q", "-B", "moved", "base");
    commit(registry("2026-09-07", "C"), "2026-09-07");
    git("checkout", "-q", "topic");
    expect(check("moved").status).toBe(0);
  });

  it("fails an undated content change that is not committed yet", () => {
    git("checkout", "-q", "-B", "topic", "base");
    writeFileSync(join(repo, "docs/threat-intel/sources.yml"), registry("2026-09-01", "B"));
    expect(check("base").status).toBe(FINDINGS);
    git("checkout", "-q", "--", ".");
  });

  it("reports a base it cannot read as a failure, not a pass", () => {
    expect(check("no-such-ref").status).toBe(2);
  });
});

describe("third-party actions", () => {
  // A tag can be moved to different code after review; a commit cannot. The
  // trailing comment is what Dependabot reads to raise the version.
  it("are pinned to a commit, with the version beside it", () => {
    const uses = readdirSync(join(ROOT, ".github/workflows")).flatMap((file) =>
      source(file)
        .split("\n")
        .filter((line) => /^\s*(- )?uses:/.test(line) && !/uses:\s*(actions\/|\.\/)/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) expect(line).toMatch(/@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
  });
});
