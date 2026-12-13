# Contributing to CoverLog

## Local setup

Use Node 24.11+, pnpm 12.26+, and Docker. Follow the [README quick start](README.md#quick-start) to install dependencies, start PostgreSQL, apply migrations, and seed demo data.

## Branch and pull request workflow

1. Create a focused branch from `main`, such as `feat/customer-portal` or `fix/order-validation`.
2. Keep credentials and runtime data out of Git. Never commit `.env`, uploaded documents, generated bundles, or local agent settings.
3. Run the same checks as CI before requesting review:

   ```bash
   pnpm db:up
   pnpm db:migrate
   pnpm db:seed
   pnpm run ci
   ```

   `pnpm run ci` runs lint, TypeScript checks, all tests, the production web build, and mobile bundle exports for web, iOS, and Android. The tests create and reset `coverlog_test`; do not point them at a database containing data you need.

4. Exercise user-facing changes in the real web or mobile app and include screenshots in the PR.
5. Complete the PR template with the changes, exact validation performed, migration impact, and any rollout notes.

GitHub Actions runs on pull requests and pushes to `main`. It uses a disposable PostgreSQL 18 service and the mock AI provider, so no AI credentials are required. A red CI check must be fixed before merging.

## AI changes

Preserve the product rule: **AI proposes, staff confirm.** AI output must remain a reviewable draft until an authorized user approves it. Document the provider and model used for any live evaluation; do not expose API keys in logs, screenshots, commits, or PR descriptions.
