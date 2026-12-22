# Security Policy

## Supported Versions

Security fixes are applied to active release branches:

| Branch | Status |
| --- | --- |
| `main` | Supported (stable production releases) |
| `beta` | Supported (staging pre-releases) |
| `alpha` | Active development (fixes land here first and are backported when critical) |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues, discussions, or pull requests.

Instead, report vulnerabilities privately using one of the following channels:

1. **GitHub Security Advisories** (preferred): Open a private vulnerability report in this repository's **Security → Advisories** tab.
2. **Direct maintainer contact**: Reach out to `@bahawww` via GitHub with a summary and reproduction steps.

### What to Include

- Affected branch, commit SHA, or Docker image tag
- Affected component (for example: `server/auth.ts`, `server/collab.ts`, `server/validate.ts`, `server/monitor.ts`, or frontend)
- Clear reproduction steps or proof-of-concept payload
- Potential impact and any suggested remediation

### Response Process

- **Acknowledgement**: Within 72 hours of receiving a report.
- **Triage & Assessment**: Maintainer reproduces the issue, evaluates severity, and coordinates a fix timeline.
- **Remediation & Disclosure**: Fixes are verified with regression tests, released on `main` (and `beta`/`alpha`), and disclosed responsibly once a patched version is available.

## Security Architecture Highlights

- Server-side RBAC (`viewer`, `editor`, `admin`) enforced on HTTP APIs and WebSocket `/collab` upgrades.
- Passwords hashed with `scrypt`; session cookies stored solely as SHA-256 hashes with rate-limited authentication.
- Fail-closed Yjs CRDT validation (`server/validate.ts`) and read-only `y-protocols/sync` filtering for viewers.
- CSRF `Origin` validation on mutating requests and WebSocket upgrades; constant-time comparison for probe tokens.
- Shell-free `ping` invocation with strict argument validation; non-root `USER node` Alpine container runtime.
- Credentials and tokens are loaded exclusively via environment variables / `.env.local` (never committed to git).
