// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync } from "fs";
import { isBuiltin } from "module";
import path from "path";
import ts from "typescript";

// What reaches a visitor's browser.
//
// package.json promises iOS 15. Its Safari can't read a regex lookbehind, and a
// pattern the parser rejects stops the whole file it sits in, so the page loads
// and none of its buttons work. No build step rewrites a regex. The engine and
// the report scrubber use lookbehind freely, because servers and extensions can
// read it, so the question is only ever which files a page pulls in.

const ROOT = path.resolve(__dirname, "..");
const SOURCE = ["app", "components", "lib"];

const sourceFiles = SOURCE.flatMap((dir) =>
  readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => path.join(dir, name)),
);

/** The code a file becomes: types, type-only imports and comments are gone. */
function compiled(file: string): string {
  return ts.transpileModule(readFileSync(path.join(ROOT, file), "utf8"), {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.ReactJSX,
      removeComments: true,
    },
  }).outputText;
}

/** The file of ours an import names, or null when it names a package. */
function resolveImport(from: string, name: string): string | null {
  const base = name.startsWith("@/")
    ? name.slice(2)
    : /^@veriguard\/detect(?:\/|$)/.test(name)
      ? name.replace("@veriguard/detect", "packages/detect/src")
      : name.startsWith(".")
        ? path.join(path.dirname(from), name)
        : null;
  if (base === null) return null;
  const found = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"].map((end) => base + end).find((file) => {
    return /\.\w+$/.test(file) && existsSync(path.join(ROOT, file));
  });
  if (!found) throw new Error(`${from} imports ${name}, which this test can't find`);
  return found;
}

interface ClientFile {
  code: string;
  /** The imports that lead here from a "use client" file. */
  chain: string[];
  packages: string[];
}

/** Every file of ours that a "use client" file brings with it. */
function clientFiles(): Map<string, ClientFile> {
  const seen = new Map<string, ClientFile>();
  const queue = sourceFiles
    .filter((file) => /^\s*["']use client["']/m.test(readFileSync(path.join(ROOT, file), "utf8")))
    .map((file) => ({ file, chain: [file] }));
  for (const { file, chain } of queue) {
    if (seen.has(file) || !/\.tsx?$/.test(file)) continue;
    const code = compiled(file);
    const imports = ts.preProcessFile(code, true, true).importedFiles.map((i) => i.fileName);
    const packages: string[] = [];
    seen.set(file, { code, chain, packages });
    for (const name of imports) {
      const target = resolveImport(file, name);
      if (target === null) packages.push(name);
      else queue.push({ file: target, chain: [...chain, target] });
    }
  }
  return seen;
}

const client = clientFiles();

describe("the code a page loads", () => {
  it("is found by following imports", () => {
    expect(client.size).toBeGreaterThan(40);
    expect([...client.keys()]).toEqual(
      expect.arrayContaining(["components/CheckFlow.tsx", "lib/emailDistiller.ts", "packages/detect/src/urlSanitizer.ts"]),
    );
  });

  it("includes the engine, whichever way a page imports it", () => {
    const from = "components/CheckFlow.tsx";
    expect(resolveImport(from, "@veriguard/detect")).toBe("packages/detect/src/index.ts");
    expect(resolveImport(from, "@veriguard/detect/regions")).toBe("packages/detect/src/regions/index.ts");
    expect(resolveImport(from, "@veriguard/detect/urlSanitizer")).toBe("packages/detect/src/urlSanitizer.ts");
    expect(resolveImport(from, "react")).toBeNull();
  });

  it("has no regex an iPhone on iOS 15 can't read", () => {
    const found = [...client].flatMap(([, { code, chain }]) =>
      (code.match(/\(\?<[=!].{0,40}/g) ?? []).map((pattern) => `${chain.join(" → ")}: ${pattern}`),
    );
    expect(found).toEqual([]);
  });

  it("has nothing that only runs on a server", () => {
    const found = [...client].flatMap(([, { chain, packages }]) =>
      packages.filter((name) => isBuiltin(name) || name === "@libsql/client").map((name) => `${chain.join(" → ")}: ${name}`),
    );
    expect(found).toEqual([]);
  });
});
