export type FileStatus =
  | "added"
  | "changed"
  | "modified"
  | "removed"
  | "renamed"
  | "copied"
  | "unchanged";

export interface ChangedFile {
  filename: string;
  status: FileStatus;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string;
  previousFilename?: string;
}

export interface PullRequestInfo {
  number: number;
  title: string;
  body: string;
  headSha: string;
  author: string;
  draft: boolean;
}

export interface Analysis {
  files: ChangedFile[];
  sourceFiles: ChangedFile[];
  testFiles: ChangedFile[];
  documentationFiles: ChangedFile[];
  sensitiveFiles: ChangedFile[];
  dependencyFiles: ChangedFile[];
  largestFile?: ChangedFile;
  additions: number;
  deletions: number;
  hasIssueLink: boolean;
  documentationOnly: boolean;
}

export type QuestionKind =
  | "behavior"
  | "tests"
  | "security"
  | "dependencies"
  | "deletion"
  | "scope"
  | "failure-mode"
  | "model";

export interface VivaQuestion {
  id: string;
  kind: QuestionKind;
  prompt: string;
  anchors: string[];
}

export interface ChallengeState {
  version: 1;
  pullNumber: number;
  headSha: string;
  createdAt: string;
  questions: VivaQuestion[];
}

export interface AnswerAssessment {
  passed: boolean;
  answers: string[];
  weakAnswers: number[];
  missingAnswers: number[];
  evidenceAnswers: number[];
}

export interface ActionConfig {
  questionCount: number;
  minAnswerLength: number;
  requireTests: boolean;
  model: string;
}
