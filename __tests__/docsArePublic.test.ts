// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { execSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// This repo is public, and `docs/threat-intel/` is a PROVENANCE archive: the
// sweeps there exist so any shipped rule can be traced to public evidence —
// why `.bond` scores +30, why "quantum ai" scores +50. Publishing them is the
// point, and it is the only thing this directory is for.
//
// Enforced rather than documented, because the failure mode is drift: a
// directory that already holds something acts as precedent for adding more of
// it, and a convention kept only in prose does not survive that. See "Where
// writing goes" in CLAUDE.md.
//
// This narrows nothing about the open-source stance: detection logic stays
// open, because obscuring keyword lists would not stop a sophisticated scammer.

const ROOT = resolve(__dirname, "..");
const DIR = resolve(ROOT, "docs/threat-intel");

describe("docs/threat-intel holds public sweeps only", () => {
  const entries = readdirSync(DIR).filter((f) => f.endsWith(".md"));

  it("has sweeps to check", () => {
    // Guards against this suite passing vacuously if the directory is emptied
    // or renamed.
    expect(entries.length).toBeGreaterThan(0);
  });

  it("names every file to the sweep convention", () => {
    // An allowlist, deliberately: `README.md` is the archive's own index and
    // everything else must be a dated sweep. Anything else is either misnamed
    // or does not belong here, and this does not need to know which.
    // threatRadar and sweepCoverage resolve these by name, so the pattern is
    // load-bearing rather than cosmetic.
    const offenders = entries.filter(
      (f) => f !== "README.md" && !/^\d{4}-\d{2}-\d{2}-threat-roadmap\.md$/.test(f),
    );
    expect(offenders).toEqual([]);
  });

  it("points nowhere outside the repo", () => {
    // Commit messages, comments and tests should stand on their own. An
    // absolute path into someone's home directory resolves for nobody else, so
    // it is noise at best. Checked across all tracked text, since a comment is
    // the easiest place to leave one.
    //
    // Deliberately a SHAPE rather than a list of names: a checked-in list of
    // the exact strings you do not want checked in is self-defeating, and this
    // file would become the one place they all appear. A path prefix is the
    // durable tell and needs no such list.
    const tracked = execSync("git ls-files -z", { cwd: ROOT, encoding: "utf8" })
      .split("\0")
      .filter((f) => /\.(md|ts|tsx|yml|yaml|json)$/.test(f));

    const HOME_PATH = /(?:\/(?:Users|home)\/[A-Za-z0-9._-]+|~)\/[A-Za-z0-9._-]/;
    // `~/.claude/` is the documented location of the global agent config, not
    // a working file — it means the same thing on every machine, which is the
    // property that makes the rest of this pattern worth flagging.
    const CONVENTIONAL = /~\/\.claude\//;
    const leaks: string[] = [];
    for (const file of tracked) {
      const text = readFileSync(resolve(ROOT, file), "utf8");
      text.split("\n").forEach((line, i) => {
        if (HOME_PATH.test(line) && !CONVENTIONAL.test(line)) leaks.push(`${file}:${i + 1}`);
      });
    }
    expect(leaks).toEqual([]);
  });

  it("keeps deployment prose free of dashboard walkthroughs", () => {
    // Runbooks are where hosting disclosure accumulates, because a click-path
    // is the easiest way to write a setup step. What a reader needs is the
    // MECHANISM — "point the deployed branch at `production`" — which survives
    // a host change and tells an attacker nothing about where this runs or
    // what it is scaled for.
    //
    // Matched as a SHAPE, not as a list of vendor names: a list would make this
    // file the one place every name appears, which is the failure it exists to
    // prevent. A dashboard walkthrough has a recognisable form — a chain of
    // UI nouns joined by arrows — so that is what this looks for.
    //
    // Scoped to prose that describes deploying. Code that reads a vendor's own
    // header or env var (`x-vercel-ip-country`, `CLOUDFLARE_API_TOKEN`) is
    // exempt by construction: the name is part of an API it must call, and
    // renaming it there would break the call rather than hide anything. The
    // threat-intel archive is exempt too — hosts named there are the
    // ATTACKER's infrastructure, which is public research and the point.
    const prose = execSync("git ls-files -- '*.md' '*.yml' '*.yaml'", {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .filter(Boolean)
      .filter((f) => !f.startsWith("docs/threat-intel/"));

    // Three or more UI nouns chained by → or >, e.g.
    // "Dashboard → Settings → Git → Production Branch".
    const WALKTHROUGH = /(?:[A-Z][A-Za-z ]{1,24}(?:→|->|»)\s*){2,}[A-Z][A-Za-z ]{1,24}/;
    const walkthroughs: string[] = [];
    for (const file of prose) {
      const text = readFileSync(resolve(ROOT, file), "utf8");
      text.split("\n").forEach((line, i) => {
        if (WALKTHROUGH.test(line)) walkthroughs.push(`${file}:${i + 1}`);
      });
    }
    expect(
      walkthroughs,
      "Dashboard click-path in deployment prose. Describe what to change " +
        "(the deployed branch, the env var) rather than which menu to click — " +
        "the mechanism outlives the host and discloses less.",
    ).toEqual([]);
  });

  it("carries no working-notes marker", () => {
    // The roadmap and the probe logs open with a "do not commit" banner. If one
    // is ever pasted in here, catch it by its own warning rather than by name.
    for (const file of entries) {
      const head = readFileSync(resolve(DIR, file), "utf8").slice(0, 600).toLowerCase();
      expect({ file, private: head.includes("do not commit") }).toEqual({
        file,
        private: false,
      });
    }
  });

  it("describes the threats, not the machine the sweep ran on", () => {
    // A sweep records what was found and the public evidence for it. How the
    // run itself went — its credentials, its environment variables, its
    // working copy — is not provenance for any rule, and in a public archive it
    // describes the owner's setup to every reader. Where a measurement could
    // not be taken, "Not measured this cycle." is the whole of what a reader
    // needs.
    //
    // Matched as SHAPES, for the reason given above: a list of the exact names
    // would be the one place they all appear. A secret-bearing env var has a
    // recognisable suffix, a local env file a recognisable name, and a note
    // about the run a recognisable phrase.
    //
    // The env-var shape is case-sensitive on purpose: lower-case `access_token`
    // is an OAuth term that phishing research has every reason to name.
    const ENV_VAR = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*_(?:TOKEN|SECRET|PASSWORD|DATABASE_URL)\b/;
    const RUN_PHRASE =
      /\.env\.(?:local|development|production)\b|\b(?:research|execution) environment\b|\bthis (?:checkout|sandbox)\b/i;
    const notes: string[] = [];
    for (const file of entries) {
      readFileSync(resolve(DIR, file), "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (ENV_VAR.test(line) || RUN_PHRASE.test(line)) notes.push(`${file}:${i + 1}`);
        });
    }
    expect(
      notes,
      "A sweep describes the run that produced it. Keep to findings and their " +
        "public sources; where a measurement was not taken, say only that.",
    ).toEqual([]);
  });
});
