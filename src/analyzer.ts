import type { Analysis, ChangedFile } from "./types.js";

const TEST_FILE =
  /(^|\/)(__tests__|tests?|specs?)(\/|\.)|\.(test|spec)\.[^.]+$/i;
const DOC_FILE =
  /(^|\/)(docs?|examples?)(\/|$)|(^|\/)(readme|changelog|contributing|license)(\.|$)|\.(md|mdx|rst|txt)$/i;
const SOURCE_FILE =
  /\.(?:[cm]?[jt]sx?|py|rb|rs|go|java|kt|kts|scala|swift|php|cs|cpp|cc|cxx|c|h|hpp|sql|vue|svelte)$/i;
const SENSITIVE_FILE =
  /(^|\/)(auth|security|permissions?|access|crypto|secrets?|sessions?|tokens?|payments?|billing|middleware)([._/-]|$)|(^|\/)(api|routes?|controllers?|handlers?)(\/|$)/i;
const DEPENDENCY_FILE =
  /(^|\/)(package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|uv\.lock|go\.(mod|sum)|cargo\.(toml|lock)|gemfile(\.lock)?|composer\.(json|lock))$/i;
const ISSUE_LINK =
  /(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#\d+|(?:^|\s)#\d+\b/i;

export function analyzePullRequest(
  files: ChangedFile[],
  body: string,
): Analysis {
  const sourceFiles = files.filter(
    (file) => SOURCE_FILE.test(file.filename) && !TEST_FILE.test(file.filename),
  );
  const testFiles = files.filter((file) => TEST_FILE.test(file.filename));
  const documentationFiles = files.filter((file) =>
    DOC_FILE.test(file.filename),
  );
  const sensitiveFiles = sourceFiles.filter((file) =>
    SENSITIVE_FILE.test(file.filename),
  );
  const dependencyFiles = files.filter((file) =>
    DEPENDENCY_FILE.test(file.filename),
  );
  const largestFile = [...files].sort(
    (left, right) => right.changes - left.changes,
  )[0];

  return {
    files,
    sourceFiles,
    testFiles,
    documentationFiles,
    sensitiveFiles,
    dependencyFiles,
    ...(largestFile ? { largestFile } : {}),
    additions: files.reduce((sum, file) => sum + file.additions, 0),
    deletions: files.reduce((sum, file) => sum + file.deletions, 0),
    hasIssueLink: ISSUE_LINK.test(body),
    documentationOnly:
      files.length > 0 && files.every((file) => DOC_FILE.test(file.filename)),
  };
}

export function extractIdentifiers(file: ChangedFile, limit = 3): string[] {
  if (!file.patch) return [];

  const candidates = new Set<string>();
  const patterns = [
    /\b(?:function|class|interface|type|enum|const|let|var|def|fn|func|struct|trait)\s+([A-Za-z_$][\w$]*)/g,
    /\b(?:export\s+)?(?:async\s+)?([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?:=>|\{)/g,
  ];

  for (const line of file.patch.split("\n")) {
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(line)) !== null) {
        const identifier = match[1];
        if (identifier && identifier.length > 2) candidates.add(identifier);
      }
    }
  }

  return [...candidates].slice(0, limit);
}

export function basename(path: string): string {
  return path.split("/").at(-1) ?? path;
}
