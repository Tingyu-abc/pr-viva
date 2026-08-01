<div align="center">

# PR Viva

### Every pull request should survive a two-minute oral exam.

[中文](README.zh-CN.md) · [Quick start](#quick-start) · [How it works](#how-it-works) · [Security](#security)

![MIT License](https://img.shields.io/badge/license-MIT-7c3aed)
![GitHub Action](https://img.shields.io/badge/GitHub-Action-111827?logo=githubactions)
![No SaaS required](https://img.shields.io/badge/SaaS-not_required-10b981)

</div>

![PR Viva asking focused questions on a pull request](assets/pr-viva-demo.svg)

PR Viva asks a pull request author a few questions grounded in their diff before a maintainer invests review time.

It does **not** guess whether code was written by AI. It asks a more useful question:

> Can the contributor explain and take responsibility for this change?

## Why

Code is now cheaper to generate than it is to review. AI detectors are unreliable, authorship is not the same as quality, and blanket bans punish responsible contributors.

PR Viva adds a small, transparent ownership gate:

- Questions are specific to the changed files, tests, security boundaries, dependencies, and failure modes.
- The pull request author answers in a normal GitHub comment.
- Answers must be substantive and cite concrete code, tests, or operational evidence.
- Maintainers can explicitly override the gate.
- Every new commit creates a fresh viva.

No hosted service, database, or checkout of untrusted pull request code is required.

## Quick start

Create `.github/workflows/pr-viva.yml` in your repository:

```yaml
name: PR Viva

on:
  pull_request_target:
    types: [opened, synchronize, reopened, ready_for_review]
  issue_comment:
    types: [created]

permissions:
  contents: read
  pull-requests: read
  issues: write
  checks: write
  models: read # Only required when the model input is set.

jobs:
  viva:
    if: >-
      github.event_name != 'issue_comment' ||
      startsWith(github.event.comment.body, '/viva')
    runs-on: ubuntu-latest
    steps:
      - uses: Tingyu-abc/pr-viva@v1
        with:
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

For production use, pin third-party actions to a full commit SHA.

The bot posts its challenge. The pull request author replies:

```text
/viva
1. `refreshSession` rotates the token before persisting the new expiry, so…
2. `session.test.ts` proves the old token is rejected because…
3. The main production failure signal is the `auth.refresh.denied` metric…
```

When every answer is long enough and contains concrete evidence, the `PR Viva / ownership` check passes. Normal CI and human review still apply.

### Enforce the gate

The check is informational until you add it to a repository ruleset. After PR Viva has run once, open **Settings → Rules → Rulesets**, require status checks to pass, and select `PR Viva / ownership`. Keep a maintainer bypass role so the explicit `/viva approve` path remains usable.

## Configuration

| Input               |  Default | Description                                                  |
| ------------------- | -------: | ------------------------------------------------------------ |
| `github-token`      | required | Reads the PR, writes comments, and creates checks.           |
| `question-count`    |      `3` | Number of questions, clamped to 2–5.                         |
| `min-answer-length` |     `80` | Minimum non-whitespace characters per answer.                |
| `require-tests`     |   `true` | Asks for evidence when source changes have no changed tests. |
| `model`             |    empty | Optional GitHub Models ID for more repo-specific questions.  |

Example with GitHub Models:

```yaml
- uses: Tingyu-abc/pr-viva@v1
  with:
    github-token: ${{ secrets.GITHUB_TOKEN }}
    model: openai/gpt-4.1
    question-count: 3
```

If model inference fails, PR Viva falls back to deterministic questions instead of blocking the workflow.

## How it works

```text
PR opened or updated
        │
        ▼
Read metadata and diff through the GitHub API
        │
        ▼
Analyze behavior anchors, tests, risk, dependencies, and scope
        │
        ▼
Post 2–5 questions and mark the ownership check action_required
        │
        ▼
Author replies with /viva + numbered answers
        │
        ├── missing / vague / no evidence ──► ask again
        │
        └── substantive + concrete ─────────► pass ownership gate
```

The deterministic engine works without an LLM. When `model` is configured, model-generated questions are combined with rule-based fallbacks. Diff content is wrapped as untrusted data and the model has no tools.

Maintainers with `write`, `maintain`, or `admin` permission can comment:

```text
/viva approve
```

## What PR Viva proves—and what it does not

PR Viva can show that an author engaged with focused questions and supplied concrete reasoning. It cannot prove:

- that the author is human;
- that no AI was used;
- that the answers were written without help;
- that the implementation is correct or secure.

That limitation is deliberate. The gate raises the cost of drive-by submissions and gives maintainers better context without making unreliable authorship claims.

## Security

The recommended workflow uses `pull_request_target` so it can comment on forked pull requests. That event runs with base-repository privileges, so the action:

- never checks out or executes pull request code;
- reads diffs through the GitHub API;
- does not interpolate untrusted PR text into shell commands;
- gives the optional model no tools or repository credentials beyond inference;
- requests only the permissions needed for comments and checks.

Do not add an `actions/checkout` step for the untrusted head branch to the PR Viva job. See [SECURITY.md](SECURITY.md) for reporting vulnerabilities.

## Development

Requires Node.js 24 or newer.

```bash
npm install
npm test
npm run build
npm run verify
```

`dist/` is committed because GitHub JavaScript actions execute the bundled artifact.

## Roadmap

- [x] Deterministic diff-aware questions
- [x] GitHub Models enhancement with safe fallback
- [x] Author-only answers and maintainer override
- [x] Stale challenge regeneration after new commits
- [ ] Repository-specific question policies
- [ ] Answer rubrics defined in `CONTRIBUTING.md`
- [ ] Check-run annotations linked to changed files
- [ ] Public benchmark against real accepted and rejected PRs

## Contributing

Good first contributions include new language-aware anchors, better question rules, fixtures from real pull requests, and documentation improvements. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

## License

[MIT](LICENSE)
