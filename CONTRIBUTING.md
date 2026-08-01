# Contributing to PR Viva

Thanks for helping make pull request review more sustainable.

## Before opening a pull request

1. Open or link an issue for behavior changes.
2. Keep the diff focused on one problem.
3. Add or update tests for new question rules and answer validation.
4. Run `npm run verify`.
5. Explain the behavior change, not just the files changed.

## Development setup

PR Viva requires Node.js 24 or newer.

```bash
npm install
npm test
npm run build
```

Core logic belongs in small modules under `src/`; GitHub event and API orchestration belongs in `src/index.ts`. Tests live under `tests/`.

## Designing good viva questions

A useful question:

- is grounded in a changed file, symbol, test, boundary, or dependency;
- asks about behavior, evidence, tradeoffs, or failure modes;
- cannot be answered by restating the PR title;
- is neutral about whether AI was used;
- is concise enough to answer in a few minutes.

Avoid style trivia, accusations, and questions that require knowledge unavailable in the repository.

## Pull request checklist

- [ ] Tests cover the new behavior.
- [ ] `npm run verify` passes.
- [ ] `dist/` was rebuilt and committed.
- [ ] Documentation was updated when inputs or behavior changed.
- [ ] No untrusted PR content is executed or interpolated into shell commands.
