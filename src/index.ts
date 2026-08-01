import * as core from "@actions/core";
import * as github from "@actions/github";
import { analyzePullRequest } from "./analyzer.js";
import { assessAnswers } from "./answers.js";
import {
  renderChallenge,
  renderReply,
  type ChallengeResult,
} from "./markdown.js";
import { generateModelQuestions } from "./models.js";
import { generateRuleQuestions, mergeModelQuestions } from "./questions.js";
import { COMMENT_MARKER, decodeState } from "./state.js";
import type {
  ActionConfig,
  Analysis,
  ChallengeState,
  ChangedFile,
  PullRequestInfo,
} from "./types.js";

type Octokit = ReturnType<typeof github.getOctokit>;

async function run(): Promise<void> {
  try {
    const token = core.getInput("github-token", { required: true });
    const config = readConfig();
    const octokit = github.getOctokit(token);
    const { owner, repo } = github.context.repo;
    const pullRequest = await getPullRequest(octokit, owner, repo);

    if (pullRequest.draft && github.context.eventName !== "issue_comment") {
      core.info(
        "PR Viva skips draft pull requests until they are marked ready for review.",
      );
      await createCheck(
        octokit,
        owner,
        repo,
        pullRequest,
        "neutral",
        "Draft pull request skipped",
        "PR Viva will ask its questions when this pull request is marked ready for review.",
      );
      core.setOutput("verdict", "skipped");
      core.setOutput("questions", "0");
      return;
    }

    const files = await getChangedFiles(
      octokit,
      owner,
      repo,
      pullRequest.number,
    );
    const analysis = analyzePullRequest(files, pullRequest.body);

    if (github.context.eventName === "issue_comment") {
      await handleComment(
        octokit,
        token,
        owner,
        repo,
        pullRequest,
        analysis,
        config,
      );
    } else {
      await createOrRefreshChallenge(
        octokit,
        token,
        owner,
        repo,
        pullRequest,
        analysis,
        config,
      );
    }
  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error));
  }
}

function readConfig(): ActionConfig {
  return {
    questionCount: clamp(parseIntegerInput("question-count", 3), 2, 5),
    minAnswerLength: clamp(
      parseIntegerInput("min-answer-length", 80),
      20,
      1_000,
    ),
    requireTests: core.getBooleanInput("require-tests"),
    model: core.getInput("model").trim(),
  };
}

async function createOrRefreshChallenge(
  octokit: Octokit,
  token: string,
  owner: string,
  repo: string,
  pullRequest: PullRequestInfo,
  analysis: Analysis,
  config: ActionConfig,
): Promise<void> {
  const ruleQuestions = generateRuleQuestions(
    pullRequest,
    analysis,
    config.questionCount,
    config.requireTests,
  );
  let questions = ruleQuestions;

  if (config.model) {
    try {
      const modelQuestions = await generateModelQuestions(
        token,
        config.model,
        pullRequest,
        analysis,
        config.questionCount,
      );
      questions = mergeModelQuestions(
        ruleQuestions,
        modelQuestions,
        config.questionCount,
        analysis,
      );
    } catch (error) {
      core.warning(
        `Model question generation failed; using deterministic questions. ${String(error)}`,
      );
    }
  }

  const state: ChallengeState = {
    version: 1,
    pullNumber: pullRequest.number,
    headSha: pullRequest.headSha,
    createdAt: new Date().toISOString(),
    questions,
  };

  await upsertChallengeComment(
    octokit,
    owner,
    repo,
    pullRequest.number,
    renderChallenge(state, analysis),
  );
  await createCheck(
    octokit,
    owner,
    repo,
    pullRequest,
    "action_required",
    "Waiting for the pull request author",
    `${questions.length} question(s) are waiting for numbered answers.`,
  );
  core.setOutput("verdict", "challenged");
  core.setOutput("questions", String(questions.length));
}

async function handleComment(
  octokit: Octokit,
  token: string,
  owner: string,
  repo: string,
  pullRequest: PullRequestInfo,
  analysis: Analysis,
  config: ActionConfig,
): Promise<void> {
  const body = String(github.context.payload.comment?.body ?? "").trim();
  const actor = String(
    github.context.payload.comment?.user?.login ?? github.context.actor,
  );
  if (!body.toLowerCase().startsWith("/viva")) {
    core.info("Ignoring a comment that is not a PR Viva command.");
    return;
  }

  const challenge = await findChallengeComment(
    octokit,
    owner,
    repo,
    pullRequest.number,
  );
  const state = challenge?.body ? decodeState(challenge.body) : undefined;
  if (!challenge || !state || state.headSha !== pullRequest.headSha) {
    await createOrRefreshChallenge(
      octokit,
      token,
      owner,
      repo,
      pullRequest,
      analysis,
      config,
    );
    core.warning(
      "The previous challenge was missing or stale, so PR Viva created a new one.",
    );
    return;
  }

  if (/^\/viva\s+approve\s*$/i.test(body)) {
    if (!(await hasWritePermission(octokit, owner, repo, actor))) {
      await postReply(
        octokit,
        owner,
        repo,
        pullRequest.number,
        `⛔ @${actor}, \`/viva approve\` requires write access.`,
      );
      await createCheck(
        octokit,
        owner,
        repo,
        pullRequest,
        "action_required",
        "Maintainer approval rejected",
        `@${actor} does not have write access.`,
      );
      core.setOutput("verdict", "needs-work");
      return;
    }

    const result: ChallengeResult = { kind: "approved", actor };
    await updateChallenge(
      octokit,
      owner,
      repo,
      challenge.id,
      renderChallenge(state, analysis, result),
    );
    await postReply(
      octokit,
      owner,
      repo,
      pullRequest.number,
      renderReply(result),
    );
    await createCheck(
      octokit,
      owner,
      repo,
      pullRequest,
      "success",
      "Maintainer override approved",
      `@${actor} approved the ownership gate.`,
    );
    core.setOutput("verdict", "approved");
    core.setOutput("questions", String(state.questions.length));
    return;
  }

  if (actor.toLowerCase() !== pullRequest.author.toLowerCase()) {
    await postReply(
      octokit,
      owner,
      repo,
      pullRequest.number,
      `⛔ @${actor}, only the pull request author @${pullRequest.author} can answer this viva. Maintainers can use \`/viva approve\`.`,
    );
    core.setOutput("verdict", "needs-work");
    return;
  }

  const assessment = assessAnswers(
    body,
    state.questions,
    config.minAnswerLength,
  );
  const result: ChallengeResult = assessment.passed
    ? { kind: "passed", actor }
    : { kind: "needs-work", actor, assessment };

  await updateChallenge(
    octokit,
    owner,
    repo,
    challenge.id,
    renderChallenge(state, analysis, result),
  );
  await postReply(
    octokit,
    owner,
    repo,
    pullRequest.number,
    renderReply(result),
  );
  await createCheck(
    octokit,
    owner,
    repo,
    pullRequest,
    assessment.passed ? "success" : "action_required",
    assessment.passed ? "Ownership demonstrated" : "Answers need another pass",
    assessment.passed
      ? `@${actor} answered ${state.questions.length} question(s) with concrete evidence.`
      : "One or more answers were missing, too short, or lacked a concrete reference.",
  );
  core.setOutput("verdict", assessment.passed ? "passed" : "needs-work");
  core.setOutput("questions", String(state.questions.length));
}

async function getPullRequest(
  octokit: Octokit,
  owner: string,
  repo: string,
): Promise<PullRequestInfo> {
  const payloadPull = github.context.payload.pull_request;
  const number = payloadPull?.number ?? github.context.payload.issue?.number;
  if (!number)
    throw new Error(
      "PR Viva must run for pull_request_target, pull_request, or issue_comment events.",
    );

  const response = await octokit.rest.pulls.get({
    owner,
    repo,
    pull_number: number,
  });
  return {
    number,
    title: response.data.title,
    body: response.data.body ?? "",
    headSha: response.data.head.sha,
    author: response.data.user?.login ?? "unknown",
    draft: response.data.draft ?? false,
  };
}

async function getChangedFiles(
  octokit: Octokit,
  owner: string,
  repo: string,
  pullNumber: number,
): Promise<ChangedFile[]> {
  const files = await octokit.paginate(octokit.rest.pulls.listFiles, {
    owner,
    repo,
    pull_number: pullNumber,
    per_page: 100,
  });

  return files.map((file) => ({
    filename: file.filename,
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
    changes: file.changes,
    ...(file.patch ? { patch: file.patch } : {}),
    ...(file.previous_filename
      ? { previousFilename: file.previous_filename }
      : {}),
  }));
}

async function findChallengeComment(
  octokit: Octokit,
  owner: string,
  repo: string,
  pullNumber: number,
): Promise<{ id: number; body?: string } | undefined> {
  const comments = await octokit.paginate(octokit.rest.issues.listComments, {
    owner,
    repo,
    issue_number: pullNumber,
    per_page: 100,
  });
  const comment = [...comments]
    .reverse()
    .find(
      (item) =>
        item.user?.type === "Bot" && item.body?.includes(COMMENT_MARKER),
    );
  return comment
    ? { id: comment.id, ...(comment.body ? { body: comment.body } : {}) }
    : undefined;
}

async function upsertChallengeComment(
  octokit: Octokit,
  owner: string,
  repo: string,
  pullNumber: number,
  body: string,
): Promise<void> {
  const existing = await findChallengeComment(octokit, owner, repo, pullNumber);
  if (existing) {
    await updateChallenge(octokit, owner, repo, existing.id, body);
  } else {
    await octokit.rest.issues.createComment({
      owner,
      repo,
      issue_number: pullNumber,
      body,
    });
  }
}

async function updateChallenge(
  octokit: Octokit,
  owner: string,
  repo: string,
  commentId: number,
  body: string,
): Promise<void> {
  await octokit.rest.issues.updateComment({
    owner,
    repo,
    comment_id: commentId,
    body,
  });
}

async function postReply(
  octokit: Octokit,
  owner: string,
  repo: string,
  pullNumber: number,
  body: string,
): Promise<void> {
  await octokit.rest.issues.createComment({
    owner,
    repo,
    issue_number: pullNumber,
    body,
  });
}

async function createCheck(
  octokit: Octokit,
  owner: string,
  repo: string,
  pullRequest: PullRequestInfo,
  conclusion: "success" | "action_required" | "neutral",
  title: string,
  summary: string,
): Promise<void> {
  await octokit.rest.checks.create({
    owner,
    repo,
    name: "PR Viva / ownership",
    head_sha: pullRequest.headSha,
    status: "completed",
    conclusion,
    details_url: `${github.context.serverUrl}/${owner}/${repo}/pull/${pullRequest.number}`,
    output: { title, summary },
  });
}

async function hasWritePermission(
  octokit: Octokit,
  owner: string,
  repo: string,
  actor: string,
): Promise<boolean> {
  const response = await octokit.rest.repos.getCollaboratorPermissionLevel({
    owner,
    repo,
    username: actor,
  });
  return ["admin", "maintain", "write"].includes(response.data.permission);
}

function parseIntegerInput(name: string, fallback: number): number {
  const value = core.getInput(name).trim();
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed))
    throw new Error(`Input ${name} must be an integer.`);
  return parsed;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

void run();
