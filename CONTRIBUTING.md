# Contributing to Nyuchi Web Services

Thank you for contributing to the [Nyuchi Web Services](https://github.com/nyuchi)
ecosystem. This is the **organization-wide default**: every repository
inherits it unless it ships its own `CONTRIBUTING.md`. A repo may add stricter
rules; nothing may relax these.

The full guide lives in Nyuchi Docs:
[Contributing](https://docs.nyuchi.com/engineering/contributing/) and the
[Engineering guide](https://docs.nyuchi.com/engineering/guide/). Also read the
[Code of Conduct](https://github.com/nyuchi/.github/blob/main/CODE_OF_CONDUCT.md), [Security policy](https://github.com/nyuchi/.github/blob/main/SECURITY.md) and
[Support](https://github.com/nyuchi/.github/blob/main/SUPPORT.md).

## Quick start

1. **Find or open an issue** before you start, for anything bigger than a
   typo. Search the open and closed ones first.
2. **Branch** (members) or **fork** (everyone else) and make the change.
3. **Open a pull request** with a [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
   title, signed commits and a DCO sign-off. Green CI and resolved review
   threads, and it is merged.

## Commit conventions

Every commit and every PR title follows Conventional Commits:
`<type>(<optional scope>)<!>: <summary>`, with `type` one of `feat`, `fix`,
`perf`, `refactor`, `docs`, `test`, `build`, `ci`, `chore`, `revert`, `style`.
Mark a breaking change with `!` or a `BREAKING CHANGE:` footer. The
`pr-title-lint` check enforces the PR title.

## Signed commits (required)

Every commit merged to `main` must be signed (GPG or SSH) and show
"Verified" on GitHub. The signing key must be registered on your account as a
**signing key**. Setup: [Contributing: signed commits](https://docs.nyuchi.com/engineering/contributing/#signed-commits-required).

## Developer Certificate of Origin (DCO)

Every commit carries a `Signed-off-by` trailer (`git commit -s`). Signing
(`-S`) and signing off (`-s`) are different; you need both.

## Branch naming

`<type>/<short-kebab-description>`, lowercase, under 50 characters, for
example `fix/auth-refresh-token`. Details:
[Contributing: branch naming](https://docs.nyuchi.com/engineering/contributing/#branch-naming).

## Pull requests

Rebase onto the latest default branch, run the repo's local checks, keep the
PR small and explain the why. Fill in the
PR template honestly. Squash or rebase merge only, linear history.

A PR is merged as soon as it is ready, without waiting for the owner: it names
its issue, it is up to date with `main`, every check is green and every review
comment is dealt with. Only a major version waits. An older branch never
removes a newer feature or breaks newer code or setup, so whoever merges first
reads what the PR takes away from the current `main`. Details:
[Engineering guide: merging](https://docs.nyuchi.com/engineering/guide/#merging-without-waiting-and-without-regressions).

## Issues

Every piece of work, whatever its size, has an issue in the repo that owns
it, opened **before the work starts**, and every PR is tied to its issue. Use
`Closes #123` when the merge completes the issue and `Refs #123` when the PR
covers only part of it. Something else you find along the way gets its own
issue. `No issue: <reason>` is for a typo only, and bot PRs are exempt. A
security vulnerability never goes in a public issue: see
[Security policy](https://github.com/nyuchi/.github/blob/main/SECURITY.md).
Details:
[Engineering guide: every piece of work has an issue](https://docs.nyuchi.com/engineering/guide/#every-piece-of-work-has-an-issue).

## Versioning

Trunk-based, `main` only. Every merge is a patch, tagged by itself, whatever
its title. A minor or a major is made by hand by the owner, and **only a minor
or a major puts a site live**. On Vercel a pull request gets no build and a
patch is built once, at its own address; to look at one pull request, put
`[preview]` in its last commit message. An urgent fix goes live as a minor.
Packages and servers ship as before: a patch publishes like any version.
Agents never make a minor or a major unless the owner asks for that release.
Rules: [Contributing: versioning](https://docs.nyuchi.com/engineering/contributing/#versioning).

## Licensing, security and governance

Contributions are licensed as described in the repo's `LICENSE`; see the
[CLA](https://github.com/nyuchi/.github/blob/main/CLA.md) and [Governance](https://github.com/nyuchi/.github/blob/main/GOVERNANCE.md). Report vulnerabilities
privately as [SECURITY.md](https://github.com/nyuchi/.github/blob/main/SECURITY.md) says.
