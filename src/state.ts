import type { ChallengeState } from "./types.js";

export const COMMENT_MARKER = "<!-- pr-viva-comment -->";
const STATE_PATTERN = /<!-- pr-viva-state:([A-Za-z0-9+/=]+) -->/;

export function encodeState(state: ChallengeState): string {
  return Buffer.from(JSON.stringify(state), "utf8").toString("base64");
}

export function decodeState(body: string): ChallengeState | undefined {
  const encoded = body.match(STATE_PATTERN)?.[1];
  if (!encoded) return undefined;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64").toString("utf8"),
    ) as Partial<ChallengeState>;
    if (
      parsed.version !== 1 ||
      typeof parsed.pullNumber !== "number" ||
      typeof parsed.headSha !== "string" ||
      !Array.isArray(parsed.questions)
    ) {
      return undefined;
    }
    return parsed as ChallengeState;
  } catch {
    return undefined;
  }
}

export function stateComment(state: ChallengeState): string {
  return `<!-- pr-viva-state:${encodeState(state)} -->`;
}
