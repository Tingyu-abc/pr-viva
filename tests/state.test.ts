import { describe, expect, it } from "vitest";
import { decodeState, stateComment } from "../src/state.js";
import type { ChallengeState } from "../src/types.js";

const state: ChallengeState = {
  version: 1,
  pullNumber: 12,
  headSha: "abcdef0123456789",
  createdAt: "2026-08-02T00:00:00.000Z",
  questions: [
    {
      id: "Q1",
      kind: "behavior",
      prompt: "What changed?",
      anchors: ["src/app.ts"],
    },
  ],
};

describe("challenge state", () => {
  it("round-trips through the hidden comment", () => {
    expect(decodeState(stateComment(state))).toEqual(state);
  });

  it("rejects invalid state", () => {
    expect(decodeState("<!-- pr-viva-state:not-base64 -->")).toBeUndefined();
    expect(decodeState("ordinary comment")).toBeUndefined();
  });
});
