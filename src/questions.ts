import { basename, extractIdentifiers } from "./analyzer.js";
import type {
  Analysis,
  PullRequestInfo,
  QuestionKind,
  VivaQuestion,
} from "./types.js";

interface Candidate {
  kind: QuestionKind;
  prompt: string;
  anchors: string[];
  priority: number;
}

export function generateRuleQuestions(
  pullRequest: PullRequestInfo,
  analysis: Analysis,
  count: number,
  requireTests: boolean,
): VivaQuestion[] {
  const candidates: Candidate[] = [];
  const mainFile = analysis.largestFile;

  if (mainFile) {
    const identifiers = extractIdentifiers(mainFile);
    const symbolText = identifiers[0]
      ? `, especially \`${identifiers[0]}\`,`
      : "";
    candidates.push({
      kind: "behavior",
      prompt: `In \`${safePath(mainFile.filename)}\`${symbolText} what user-visible or caller-visible behavior changes, and why is that change necessary?`,
      anchors: [mainFile.filename, basename(mainFile.filename), ...identifiers],
      priority: 100,
    });
  }

  if (
    requireTests &&
    analysis.sourceFiles.length > 0 &&
    analysis.testFiles.length === 0
  ) {
    candidates.push({
      kind: "tests",
      prompt:
        "This PR changes source code but no test files. Which existing test proves the new behavior, or why would adding a test provide no useful signal?",
      anchors: [
        "test",
        "spec",
        ...analysis.sourceFiles
          .slice(0, 2)
          .map((file) => basename(file.filename)),
      ],
      priority: 95,
    });
  } else if (analysis.testFiles.length > 0) {
    const testFile = analysis.testFiles[0]!;
    candidates.push({
      kind: "tests",
      prompt: `Which assertion in \`${safePath(testFile.filename)}\` would fail before this change and pass afterward? Describe the failure it prevents.`,
      anchors: [
        testFile.filename,
        basename(testFile.filename),
        "test",
        "assert",
      ],
      priority: 85,
    });
  }

  if (analysis.sensitiveFiles.length > 0) {
    const file = analysis.sensitiveFiles[0]!;
    candidates.push({
      kind: "security",
      prompt: `\`${safePath(file.filename)}\` is on a security-sensitive path. What untrusted input or privilege boundary reaches this code, and how does the PR preserve validation and authorization?`,
      anchors: [
        file.filename,
        basename(file.filename),
        "validation",
        "authorization",
        "permission",
        "input",
      ],
      priority: 92,
    });
  }

  if (analysis.dependencyFiles.length > 0) {
    const files = analysis.dependencyFiles
      .slice(0, 2)
      .map((file) => `\`${safePath(file.filename)}\``);
    candidates.push({
      kind: "dependencies",
      prompt: `This PR changes dependency metadata in ${files.join(" and ")}. Which dependency behavior changed, and what compatibility or rollback risk did you check?`,
      anchors: analysis.dependencyFiles.flatMap((file) => [
        file.filename,
        basename(file.filename),
        "dependency",
        "version",
      ]),
      priority: 80,
    });
  }

  if (
    analysis.deletions > analysis.additions &&
    analysis.deletions > 20 &&
    mainFile
  ) {
    candidates.push({
      kind: "deletion",
      prompt: `This PR removes more code than it adds. What behavior was intentionally removed, and how did you verify that no remaining caller depends on it?`,
      anchors: [
        mainFile.filename,
        basename(mainFile.filename),
        "caller",
        "removed",
      ],
      priority: 75,
    });
  }

  if (analysis.files.length >= 10) {
    candidates.push({
      kind: "scope",
      prompt: `The change spans ${analysis.files.length} files. Which files are essential to the requested behavior, and which coupling made a smaller diff impractical?`,
      anchors: analysis.files
        .slice(0, 3)
        .map((file) => basename(file.filename)),
      priority: 70,
    });
  }

  candidates.push({
    kind: "failure-mode",
    prompt:
      "What is the most likely way this change could fail in production, and what concrete signal would reveal that failure?",
    anchors: ["error", "failure", "log", "metric", "test", "monitor"],
    priority: 60,
  });

  if (!analysis.hasIssueLink) {
    candidates.push({
      kind: "scope",
      prompt: `The PR description does not link an issue. What exact problem does “${truncate(safeInline(pullRequest.title), 90)}” solve, and what is deliberately out of scope?`,
      anchors: [
        "scope",
        "problem",
        ...analysis.files.slice(0, 2).map((file) => basename(file.filename)),
      ],
      priority: 65,
    });
  }

  const selected = candidates
    .sort((left, right) => right.priority - left.priority)
    .filter(
      (candidate, index, all) =>
        all.findIndex((item) => item.kind === candidate.kind) === index,
    )
    .slice(0, count);

  return selected.map((candidate, index) => ({
    id: `Q${index + 1}`,
    kind: candidate.kind,
    prompt: candidate.prompt,
    anchors: [...new Set(candidate.anchors.filter(Boolean))],
  }));
}

export function mergeModelQuestions(
  rules: VivaQuestion[],
  modelPrompts: string[],
  count: number,
  analysis: Analysis,
): VivaQuestion[] {
  const modelQuestions = modelPrompts.map((prompt, index) => ({
    id: `M${index + 1}`,
    kind: "model" as const,
    prompt: truncate(safeInline(prompt), 500),
    anchors: analysis.files
      .slice(0, 4)
      .flatMap((file) => [file.filename, basename(file.filename)]),
  }));

  const combined = [...modelQuestions, ...rules]
    .filter((question) => question.prompt.length >= 20)
    .filter(
      (question, index, all) =>
        all.findIndex(
          (item) => normalize(item.prompt) === normalize(question.prompt),
        ) === index,
    )
    .slice(0, count);

  return combined.map((question, index) => ({
    ...question,
    id: `Q${index + 1}`,
  }));
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/\W+/g, " ").trim();
}

function safeInline(value: string): string {
  return value
    .replace(/<!--|-->/g, "")
    .replace(/@/g, "＠")
    .replace(/\s+/g, " ")
    .trim();
}

function safePath(value: string): string {
  return safeInline(value).replace(/`/g, "ʼ");
}
