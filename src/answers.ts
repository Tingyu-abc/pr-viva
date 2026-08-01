import type { AnswerAssessment, VivaQuestion } from "./types.js";

export function parseVivaAnswers(comment: string): string[] {
  const lines = comment
    .replace(/^\s*\/viva(?:\s+answer)?\s*$/im, "")
    .split(/\r?\n/);
  const answers = new Map<number, string[]>();
  let current: number | undefined;

  for (const line of lines) {
    const numbered = line.match(/^\s*(\d+)[.):]\s*(.*)$/);
    if (numbered) {
      current = Number(numbered[1]);
      answers.set(current, [numbered[2] ?? ""]);
      continue;
    }
    if (current !== undefined) answers.get(current)?.push(line);
  }

  if (answers.size > 0) {
    return [...answers.entries()]
      .sort(([left], [right]) => left - right)
      .map(([, parts]) => parts.join("\n").trim());
  }

  return lines
    .join("\n")
    .split(/\n\s*\n/)
    .map((answer) => answer.trim())
    .filter(Boolean);
}

export function assessAnswers(
  comment: string,
  questions: VivaQuestion[],
  minAnswerLength: number,
): AnswerAssessment {
  const answers = parseVivaAnswers(comment);
  const missingAnswers: number[] = [];
  const weakAnswers: number[] = [];
  const evidenceAnswers: number[] = [];

  questions.forEach((question, index) => {
    const answer = answers[index];
    if (!answer) {
      missingAnswers.push(index + 1);
      return;
    }

    const compactLength = answer.replace(/\s/g, "").length;
    if (compactLength < minAnswerLength) weakAnswers.push(index + 1);

    if (hasConcreteEvidence(answer, question.anchors))
      evidenceAnswers.push(index + 1);
  });

  const everyAnswerHasEvidence = evidenceAnswers.length === questions.length;
  return {
    passed:
      missingAnswers.length === 0 &&
      weakAnswers.length === 0 &&
      everyAnswerHasEvidence,
    answers,
    weakAnswers,
    missingAnswers,
    evidenceAnswers,
  };
}

function hasConcreteEvidence(answer: string, anchors: string[]): boolean {
  const normalized = answer.toLowerCase();
  const citesCode = /`[^`]+`/.test(answer);
  const citesAnchor = anchors.some(
    (anchor) => anchor.length >= 3 && normalized.includes(anchor.toLowerCase()),
  );
  const citesTechnicalEvidence =
    /\b(test|spec|assert|function|class|method|error|exception|log|metric|trace|caller|request|response|database|query|validation|permission|rollback)\b/i.test(
      answer,
    );
  return citesCode || citesAnchor || citesTechnicalEvidence;
}
