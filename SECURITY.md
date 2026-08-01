# Security policy

## Reporting a vulnerability

Please do not open a public issue for a vulnerability that could expose repository tokens, execute untrusted pull request code, bypass maintainer authorization, or inject instructions into model prompts.

Use GitHub Private Vulnerability Reporting on the repository's **Security** tab. Include the affected commit, event type, proof of concept, and expected impact.

## Security model

PR Viva is designed for `pull_request_target`, where workflows execute with the base repository's privileges. The action therefore treats all pull request metadata, comments, filenames, patches, and model output as untrusted.

The action does not:

- checkout or execute code from the pull request head;
- run shell commands containing pull request content;
- expose the GitHub token to pull request code;
- give the optional model tool access;
- accept `/viva approve` without checking repository write permission.

Users must not add a checkout of an untrusted head branch to the same privileged job.
