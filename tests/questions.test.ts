import { describe, expect, it } from "vitest";
import { analyzePullRequest } from "../src/analyzer.js";
import {
  generateRuleQuestions,
  mergeModelQuestions,
} from "../src/questions.js";
import type { ChangedFile, PullRequestInfo } from "../src/types.js";

const pullRequest: PullRequestInfo = {
  number: 7,
  title: "Harden session refresh",
  body: "Fixes #6",
  headSha: "abc123",
  author: "octocat",
  draft: false,
};

function file(
  filename: string,
  overrides: Partial<ChangedFile> = {},
): ChangedFile {
  return {
    filename,
    status: "modified",
    additions: 20,
    deletions: 4,
    changes: 24,
    patch: "+export function refreshSession() {\n+  return true;\n+}",
    ...overrides,
  };
}

describe("generateRuleQuestions", () => {
  it("prioritizes behavior, missing tests, and security", () => {
    const analysis = analyzePullRequest(
      [file("src/auth/session.ts")],
      pullRequest.body,
    );
    const questions = generateRuleQuestions(pullRequest, analysis, 3, true);

    expect(questions).toHaveLength(3);
    expect(questions.map((question) => question.kind)).toEqual([
      "behavior",
      "tests",
      "security",
    ]);
    expect(questions[0]?.prompt).toContain("refreshSession");
  });

  it("asks about the changed assertion when tests are present", () => {
    const analysis = analyzePullRequest(
      [file("src/cache.ts"), file("tests/cache.test.ts")],
      pullRequest.body,
    );
    const questions = generateRuleQuestions(pullRequest, analysis, 3, true);
    expect(
      questions.some((question) =>
        question.prompt.includes("tests/cache.test.ts"),
      ),
    ).toBe(true);
  });

  it("caps the question count", () => {
    const analysis = analyzePullRequest([file("src/auth/session.ts")], "");
    expect(generateRuleQuestions(pullRequest, analysis, 2, true)).toHaveLength(
      2,
    );
  });
});

describe("mergeModelQuestions", () => {
  it("puts specific model questions first and fills with deterministic fallbacks", () => {
    const analysis = analyzePullRequest(
      [file("src/auth/session.ts")],
      pullRequest.body,
    );
    const rules = generateRuleQuestions(pullRequest, analysis, 3, true);
    const merged = mergeModelQuestions(
      rules,
      [
        "Why does refreshSession rotate the token before persisting the new expiry?",
      ],
      3,
      analysis,
    );

    expect(merged).toHaveLength(3);
    expect(merged[0]?.kind).toBe("model");
    expect(merged.map((question) => question.id)).toEqual(["Q1", "Q2", "Q3"]);
  });

  it("flattens and bounds untrusted model output", () => {
    const analysis = analyzePullRequest(
      [file("src/auth/session.ts")],
      pullRequest.body,
    );
    const rules = generateRuleQuestions(pullRequest, analysis, 2, true);
    const hostile = `<!-- injected -->\n@maintainer Why did this change happen? ${"x".repeat(700)}`;
    const merged = mergeModelQuestions(rules, [hostile], 2, analysis);

    expect(merged[0]?.prompt).not.toContain("<!--");
    expect(merged[0]?.prompt).not.toContain("@maintainer");
    expect(merged[0]?.prompt).not.toContain("\n");
    expect(merged[0]?.prompt.length).toBeLessThanOrEqual(500);
  });
});
