import { COMMENT_MARKER, stateComment } from "./state.js";
import type { Analysis, AnswerAssessment, ChallengeState } from "./types.js";

export type ChallengeResult =
  | { kind: "waiting" }
  | { kind: "passed"; actor: string }
  | { kind: "approved"; actor: string }
  | { kind: "needs-work"; actor: string; assessment: AnswerAssessment };

export function renderChallenge(
  state: ChallengeState,
  analysis: Analysis,
  result: ChallengeResult = { kind: "waiting" },
): string {
  const questions = state.questions
    .map((question, index) => `${index + 1}. ${question.prompt}`)
    .join("\n");
  const status = renderResult(result, state.questions.length);
  const testSignal =
    analysis.testFiles.length > 0
      ? `${analysis.testFiles.length} test file(s) changed`
      : "no test files changed";
  const issueSignal = analysis.hasIssueLink
    ? "linked issue found"
    : "no linked issue found";

  return `${COMMENT_MARKER}
## PR Viva · Ownership check

> Every pull request should survive a two-minute oral exam.

This is **not an AI detector** and it does not certify correctness. It checks that the author can explain the behavior, evidence, and risk behind this change before a maintainer invests review time.

**Change snapshot:** ${analysis.files.length} file(s), +${analysis.additions}/-${analysis.deletions} · ${testSignal} · ${issueSignal} · head \`${state.headSha.slice(0, 7)}\`

### Your viva

${questions}

### How to answer

Reply as the pull request author. Keep the command on its own line and number every answer:

\`\`\`text
/viva
1. Your answer with a concrete file, symbol, test, metric, or failure signal…
2. Your answer…
3. Your answer…
\`\`\`

A maintainer with write access can use \`/viva approve\`. New commits create a fresh challenge.

${status}

<sub>PR Viva verifies demonstrated ownership, not authorship or correctness.</sub>
${stateComment(state)}`;
}

export function renderReply(result: ChallengeResult): string {
  if (result.kind === "passed") {
    return `✅ **PR Viva passed.** @${result.actor} answered every question with enough concrete evidence for the ownership gate. This is not a correctness approval; normal review and CI still apply.`;
  }
  if (result.kind === "approved") {
    return `✅ **PR Viva approved by maintainer @${result.actor}.** Normal review and CI still apply.`;
  }
  if (result.kind === "needs-work") {
    const details = assessmentProblems(result.assessment);
    return `🟠 **PR Viva needs another pass.** ${details} Edit your reasoning, then reply again with \`/viva\` and all numbered answers.`;
  }
  return "🟣 **PR Viva is waiting for the pull request author.**";
}

function renderResult(result: ChallengeResult, questionCount: number): string {
  if (result.kind === "waiting") {
    return "### Status: 🟣 Awaiting the author\n\nThe ownership check remains pending until the author answers all questions.";
  }
  if (result.kind === "passed") {
    return `### Status: ✅ Ownership demonstrated\n\n@${result.actor} supplied ${questionCount} substantive, concrete answer(s).`;
  }
  if (result.kind === "approved") {
    return `### Status: ✅ Maintainer approved\n\n@${result.actor} used the explicit maintainer override.`;
  }
  return `### Status: 🟠 Needs another pass\n\n${assessmentProblems(result.assessment)}`;
}

function assessmentProblems(assessment: AnswerAssessment): string {
  const problems: string[] = [];
  if (assessment.missingAnswers.length > 0) {
    problems.push(`missing answer(s): ${assessment.missingAnswers.join(", ")}`);
  }
  if (assessment.weakAnswers.length > 0) {
    problems.push(`answer(s) too short: ${assessment.weakAnswers.join(", ")}`);
  }

  const evidenceMissing = assessment.answers
    .map((_, index) => index + 1)
    .filter((index) => !assessment.evidenceAnswers.includes(index));
  if (evidenceMissing.length > 0) {
    problems.push(
      `answer(s) need a concrete code/test/operational reference: ${evidenceMissing.join(", ")}`,
    );
  }
  return problems.length > 0
    ? `${capitalize(problems.join("; "))}.`
    : "Please answer every question.";
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
