import { describe, expect, it } from "vitest";
import { assessAnswers, parseVivaAnswers } from "../src/answers.js";
import type { VivaQuestion } from "../src/types.js";

const questions: VivaQuestion[] = [
  {
    id: "Q1",
    kind: "behavior",
    prompt: "What changed?",
    anchors: ["session.ts", "refreshSession"],
  },
  {
    id: "Q2",
    kind: "tests",
    prompt: "What proves it?",
    anchors: ["session.test.ts", "test"],
  },
];

describe("parseVivaAnswers", () => {
  it("parses numbered multiline answers", () => {
    const parsed = parseVivaAnswers(`/viva
1. The \`refreshSession\` function now rotates tokens.
   This keeps the old token from being reused.
2. The session test checks the old token is rejected.`);

    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toContain("old token");
    expect(parsed[1]).toContain("session test");
  });
});

describe("assessAnswers", () => {
  it("passes complete, substantive answers with concrete evidence", () => {
    const result = assessAnswers(
      `/viva
1. In \`session.ts\`, \`refreshSession\` rotates the token before saving the expiry so a replayed request cannot reuse the previous credential.
2. The \`session.test.ts\` test asserts that the old token returns an authorization error while the newly issued token succeeds.`,
      questions,
      60,
    );

    expect(result.passed).toBe(true);
    expect(result.evidenceAnswers).toEqual([1, 2]);
  });

  it("reports missing and short answers", () => {
    const result = assessAnswers("/viva\n1. It works.", questions, 60);
    expect(result.passed).toBe(false);
    expect(result.weakAnswers).toEqual([1]);
    expect(result.missingAnswers).toEqual([2]);
  });

  it("requires a concrete reference even when an answer is long", () => {
    const result = assessAnswers(
      `/viva
1. This change is necessary because the previous behavior was not ideal and the new behavior is much clearer for everyone who uses the application in ordinary situations.
2. Everything has been carefully considered and manually reviewed across many possible situations to make sure the implementation behaves as people would expect.`,
      questions,
      60,
    );
    expect(result.passed).toBe(false);
    expect(result.evidenceAnswers).toEqual([]);
  });
});
