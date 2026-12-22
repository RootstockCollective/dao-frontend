# Contributing to dao-frontend

Thank you for your interest in the RootstockCollective dApp. This guide is for developers who are not members of the RootstockCollective GitHub organization. It explains what you can change, how to submit it, and what happens to your pull request once it is open.

`dao-frontend` accepts contributions through pull requests. Some parts of the repository are maintained only by the team, and every external pull request goes through a security validation before it is merged. The process is the same for every contributor outside the organization.

## Before you start

- Read [`README.md`](README.md) for local setup and [`docs/FORK_SETUP.md`](docs/FORK_SETUP.md) to run against a local fork of Rootstock.
- Look for an existing issue. For anything larger than a small fix, open an issue first and wait for a maintainer to confirm the approach. A pull request that nobody asked for may be closed without review.
- Security vulnerabilities are **not** reported through issues or pull requests. Use the private advisory form linked in [`SECURITY.md`](SECURITY.md).

## Where pull requests go

- Fork the repository and work on a branch in your fork.
- Open your pull request against the **`develop`** branch. Pull requests from forks that target any other branch fail the path policy check and are closed.
- The team merges `develop` into `main` as part of a release. You do not need to do anything for that.
- Keep one topic per pull request. Small, focused changes are reviewed sooner than large mixed ones.

## What you can change

Most of the application is open to contributions: pages and components under `src/app` and `src/components`, hooks, stores, styles, Storybook stories, unit and end-to-end tests, and documentation under `docs/` (except `docs/security/`).

The two lists below are summaries. The complete lists are the `forbidden` and `review_required` entries of [`.github/security/paths-policy.json`](.github/security/paths-policy.json).

### Files maintained only by the team

A pull request from a fork that changes any of these fails the `policy` job of the `PR security checks` workflow. If your change needs one of them, say so in the pull request description and a maintainer will make that part of the change.

| Path | What it contains |
|---|---|
| `.github/` | CI/CD workflows and automation |
| `helm/`, `Dockerfile`, Compose files, `.dockerignore` | Deployment configuration |
| `scripts/`, `.husky/`, `.workflow/` | Maintenance scripts, Git hooks and team conventions |
| `.env`, `.env.*` | Contract addresses, chain IDs, RPC and API endpoints per environment |
| `.nvmrc`, `.npmrc`, files of other package managers (`yarn.lock`, `pnpm-lock.yaml`, `bun.lock`, `npm-shrinkwrap.json`) | Toolchain and registry configuration |
| Build and lint configuration files other than the ones listed in the next section (Babel, SWC, Prettier, other `next.config.*`, `eslint.config.*` and `postcss.config.*` variants) | Build configuration |
| `.gitattributes`, `.gitmodules`, `.lfsconfig`, `.semgrepignore`, `zizmor.yml` | Repository and scanner configuration |
| `.vscode/`, `.devcontainer/`, `.idea/`, `.claude/`, `.cursor/`, `.cursorrules`, `.mcp.json`, `AGENTS.md`, `CLAUDE.md` | Editor and coding-assistant configuration |
| `CODEOWNERS`, `SECURITY.md`, `CONTRIBUTING.md`, `docs/security/` | Review, disclosure and contribution policy |

A pull request from a fork also cannot add symbolic links or Git submodules, or binary files other than images and other media.

### Files that a maintainer reviews change by change

You may change these. Expect a slower review, and explain each change to them in the pull request description.

| Path | What reviewers look for |
|---|---|
| `package.json` (any), `package-lock.json` | Every new dependency is justified, has no install script and resolves from `registry.npmjs.org` |
| `next.config.mjs`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs`, `prisma/` | Build, headers, schema |
| `vitest.config.ts`, `vitest.setup.ts`, `cypress.config.ts`, `cypress/`, `.storybook/` | Test and Storybook configuration |
| `src/lib/contracts.ts`, `src/lib/abis/`, `src/lib/tokens.ts`, `src/lib/constants.ts` | Any contract address, ABI or token definition |
| `src/lib/endpoints.ts`, `src/lib/links.ts`, `src/lib/viemPublicClient.ts` | External URLs and RPC configuration |
| `src/config/`, `src/shared/walletConnection/`, `src/shared/trezor-connector/` | Wallet connection and chain configuration |
| `src/shared/hooks/contracts/`, `src/shared/stores/swap/`, `src/lib/swap/`, `src/app/user/Swap/` | Transaction building, approvals, swaps |
| `src/app/api/`, `src/pages/`, `src/proxy.ts`, `src/middleware.ts`, `src/lib/auth/`, `src/instrumentation*.ts` | Server routes, auth, proxying, telemetry |
| `src/app/layout.tsx`, `src/app/providers/` | Root layout and application providers |
| `public/` | Static files served as they are |

## Rules every pull request follows

1. **Explain every new contract address, chain ID, RPC URL and external domain.** The validation lists the addresses, URLs and hostnames your change adds or removes, and a maintainer verifies each one. Put the reason in the pull request description.
2. **Token approvals are for exact amounts.** `approve(spender, maxUint256)` or any equivalent unbounded allowance is not accepted.
3. **Chain configuration is centralized.** Do not call `wallet_addEthereumChain` or build chain parameters outside the central wagmi/AppKit configuration.
4. **No dynamic code.** `eval`, `new Function`, `import()` with a non-literal specifier, scripts created at run time and decoding of embedded base64 or hex data are not accepted.
5. **Dependencies.** Prefer no new dependency. If one is unavoidable, it comes from the npm registry, has no `install` or `postinstall` script, and is named and justified in the description. Add it with `npm install <name>` so that npm writes `package-lock.json`; do not edit the lockfile by hand.
6. **No secrets.** Not in code, not in tests, not in `.env` files. Pull requests are scanned for credentials.
7. **HTML from data is sanitized.** `dangerouslySetInnerHTML` is used only with `DOMPurify.sanitize()`.
8. **Local checks pass before you push.** `npm run lint`, `npm run lint-tsc`, `npm run test`, `npm run build`. The Husky hooks run most of this for you.
9. **Follow the existing conventions** in `.workflow/rules/`: coding conventions, commit messages, mobile-first, tests and docs alongside the change.
10. **Sign your commits** if you can (`git commit -S`).

## What happens after you open the pull request

1. **Run approval.** The checks on a pull request from a fork start after a maintainer approves the run. Checks that show as waiting for approval are expected.
2. **Automatic checks.** Lint, type check, build, unit and end-to-end tests, CodeQL, dependency review and the `PR security checks` workflow (path policy, lockfile, secrets, workflow audit, Semgrep). They give you early feedback on your change. Fix the ones that fail and push again.
3. **Review.** A maintainer reads the diff and the description.
4. **Security validation.** A maintainer starts the `Security validation` workflow for your pull request. It posts one comment with the result of each check. The maintainer confirms the `warn` items against your description; `fail` items have to be fixed. The validation belongs to the commit it ran on, so it runs again after every push.
5. **Merge.** A maintainer merges into `develop` when the review is complete and the validation of the latest commit has no `fail` items. Your change reaches production with a later release from `main`.

A complete, small pull request typically takes one to two weeks to merge. Larger changes, and changes to files that are reviewed change by change, take longer.

The controls themselves are described in [`docs/security/EXTERNAL_CONTRIBUTIONS.md`](docs/security/EXTERNAL_CONTRIBUTIONS.md).

## Pull request description

The template asks what changes and why, how you tested it and, where it applies, every new dependency, address, URL or external host with the reason it is needed. A description that answers those questions upfront is the most effective way to speed up the review.

## Licensing

By contributing you agree that your contribution is licensed under the license in [`LICENSE`](LICENSE).

## Questions

Open an issue. For anything related to security, use the private channel in [`SECURITY.md`](SECURITY.md).
