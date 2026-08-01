import { describe, expect, it } from "vitest";
import { analyzePullRequest, extractIdentifiers } from "../src/analyzer.js";
import type { ChangedFile } from "../src/types.js";

function file(
  filename: string,
  overrides: Partial<ChangedFile> = {},
): ChangedFile {
  return {
    filename,
    status: "modified",
    additions: 10,
    deletions: 2,
    changes: 12,
    ...overrides,
  };
}

describe("analyzePullRequest", () => {
  it("classifies source, tests, docs, dependencies, and sensitive paths", () => {
    const analysis = analyzePullRequest(
      [
        file("src/auth/session.ts"),
        file("src/auth/session.test.ts"),
        file("README.md"),
        file("package-lock.json"),
      ],
      "Fixes #42",
    );

    expect(analysis.sourceFiles.map((item) => item.filename)).toEqual([
      "src/auth/session.ts",
    ]);
    expect(analysis.testFiles.map((item) => item.filename)).toEqual([
      "src/auth/session.test.ts",
    ]);
    expect(analysis.documentationFiles.map((item) => item.filename)).toEqual([
      "README.md",
    ]);
    expect(analysis.sensitiveFiles.map((item) => item.filename)).toEqual([
      "src/auth/session.ts",
    ]);
    expect(analysis.dependencyFiles.map((item) => item.filename)).toEqual([
      "package-lock.json",
    ]);
    expect(analysis.hasIssueLink).toBe(true);
    expect(analysis.documentationOnly).toBe(false);
  });

  it("recognizes documentation-only changes", () => {
    const analysis = analyzePullRequest(
      [file("docs/usage.md"), file("CHANGELOG.md")],
      "Documentation refresh",
    );
    expect(analysis.documentationOnly).toBe(true);
    expect(analysis.sourceFiles).toHaveLength(0);
  });

  it("chooses the file with the largest churn", () => {
    const analysis = analyzePullRequest(
      [
        file("src/small.ts", { changes: 4 }),
        file("src/large.ts", { changes: 100 }),
      ],
      "",
    );
    expect(analysis.largestFile?.filename).toBe("src/large.ts");
  });
});

describe("extractIdentifiers", () => {
  it("extracts added declarations from a patch", () => {
    const changed = file("src/cache.ts", {
      patch: [
        "@@ -1,2 +1,4 @@",
        "+export function buildCache() {",
        "+class CacheStore {",
        "+const cacheKey = () => {",
      ].join("\n"),
    });
    expect(extractIdentifiers(changed)).toEqual([
      "buildCache",
      "CacheStore",
      "cacheKey",
    ]);
  });
});
