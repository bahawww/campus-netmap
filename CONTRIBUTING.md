# Contributing to Campus NetMap

Thank you for your interest in contributing to **Campus NetMap**. Whether you are fixing a bug, improving accessibility or localization, strengthening test coverage, or building telemetry integrations, this guide covers how development and review work here.

## Development Setup

### Prerequisites

- **Node.js `>= 22.18`** (required for `node:sqlite` and native TypeScript type stripping)
- **Docker** (optional, for testing production container builds)

### Getting Started

```bash
git clone https://github.com/bahawww/campus-netmap.git
cd campus-netmap
npm ci
```

Create a local `.env.local` (gitignored) for the initial admin user:

```bash
NETMAP_USER=admin
NETMAP_PASS=dev-password-change-me
```

Start the dev server:

```bash
npm run dev
```

## Branch & Release Workflow

Campus NetMap uses a three-branch promotion pipeline:

- **`alpha`** — Primary integration branch for new features and active development.
- **`beta`** — Staging branch promoted from `alpha` via pull request for soak testing.
- **`main`** — Production release branch promoted from `beta` via pull request.

Guidelines:

- Target **`alpha`** for new features and enhancements.
- Target **`main`** (and cherry-pick/sync to `beta`/`alpha`) for urgent security or documentation fixes.
- Keep pull requests focused and scoped to a single concern so review and rollback remain straightforward.

## Architectural & Hygiene Rules

Several core invariants are enforced by automated tests (including `tests/hygiene.test.ts`):

1. **Zero-framework server**: Code under `server/` must never import from `vite`. Both Vite dev and standalone production (`server/index.ts`) mount the same plugins via `server/host.ts` and `server/plugins.ts`.
2. **Single Yjs gateway**: All server-side `yjs` and `y-websocket` imports must go through `server/y.ts` to guarantee a single CRDT runtime instance and startup safety checks.
3. **Fail-closed server validation**: Any new entity type, field, or API mutation must be validated server-side (`server/validate.ts` / endpoint handlers) with matching unit and integration tests.
4. **Pure domain modules**: Geometry (`src/geo.ts`), cable length calculations (`src/links.ts`), graph analysis (`src/analysis.ts`), and topology layout/classification (`src/topology/`) must remain pure and deterministic.
5. **No secrets in commits**: Never commit `.env.local`, tokens, passwords, or real production SQLite databases.

## Verification Before Opening a PR

Run the full CI verification suite locally before submitting a pull request:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

For UI changes, verify both **light and dark modes** across **desktop and mobile** viewports, and include screenshots in your pull request description when visual layout changes.

## Issue Triage & Pull Request Review

- Use the provided [Bug Report](.github/ISSUE_TEMPLATE/bug_report.yml) and [Feature Request](.github/ISSUE_TEMPLATE/feature_request.yml) templates so issues can be triaged quickly.
- Fill out the [Pull Request Template](.github/PULL_REQUEST_TEMPLATE.md), linking related issues and summarizing how changes were verified.
- For security vulnerabilities, **do not** open a public issue or PR—follow [SECURITY.md](SECURITY.md).

## Code of Conduct

All contributors and maintainers are expected to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
