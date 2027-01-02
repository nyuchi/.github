# nyuchi/.github

This repository holds **organization-wide defaults** for every repo
under [Nyuchi Africa](https://github.com/nyuchi) — the company that
operates the infrastructure under Mukoko, the Nyuchi products and the
Bundu commons — and the canonical
[Nyuchi Architecture](./profile/canonical/NYUCHI_ARCHITECTURE.md).

Anything here is inherited by every repository in the org that does
not define its own equivalent file.

This repository holds GitHub's own files and the code that implements the
org's standards. How Nyuchi is run, developed and built is documented in
[Nyuchi Docs](https://docs.nyuchi.com): the [Engineering guide](https://docs.nyuchi.com/engineering/guide/),
[Contributing](https://docs.nyuchi.com/engineering/contributing/) and the
[Playbooks](https://docs.nyuchi.com/playbooks/).

## What's in this repo

### Repo basics

| Path                             | Purpose                                                                                                                                                                                                                                                                                                                                                         | Status |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----: |
| `LICENSE`                        | MIT. Declares the terms every other file in this repo ships under, so downstream consumers copying a workflow template or CODEOWNERS example know their obligations.                                                                                                                                                                                            |   ✅   |
| `.github/workflows/lint.yml`     | Strict lint CI for _this_ repo. Five **blocking** jobs: `actionlint`, `JSON validity`, `prettier`, `markdownlint`, `yamllint`. CI does not auto-fix; the developer fixes locally and pushes. All five names go in required status checks.                                                                                                                       |   ✅   |
| `.github/workflows/org-lint.yml` | **Org-required lint.** The `nyuchi` org ruleset's "Require workflows to pass" rule runs it on every pull request in every repo, so no repo needs its own `lint.yml` or lint configs (the reusable falls back to the configs here). Private repos with a merge queue run it only in the queue, once for each change. Each org's `.github` repo has its own copy. |   ✅   |
| `.yamllint.yaml`                 | yamllint config, relaxed for GitHub Actions (`on:` truthy disabled, line-length warns at 120).                                                                                                                                                                                                                                                                  |   ✅   |
| `.markdownlint.jsonc`            | markdownlint-cli2 config, relaxed for inline HTML and long prose lines.                                                                                                                                                                                                                                                                                         |   ✅   |
| `.prettierrc`                    | Prettier config: `printWidth: 80`, `proseWrap: preserve`, LF endings.                                                                                                                                                                                                                                                                                           |   ✅   |
| `.prettierignore`                | Excludes YAML (handled by yamllint/actionlint), `LICENSE`, CODEOWNERS files, and the governance and canonical documents.                                                                                                                                                                                                                                        |   ✅   |
| `.markdownlint-cli2.jsonc`       | Skips `profile/canonical/`, the Founder's documents committed byte-for-byte. Rules stay in `.markdownlint.jsonc`.                                                                                                                                                                                                                                               |   ✅   |

### Org profile

| Path                                       | Purpose                                                                                                                                  | Status |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | :----: |
| `profile/README.md`                        | Landing page shown at <https://github.com/nyuchi>.                                                                                       |   ✅   |
| `profile/canonical/NYUCHI_ARCHITECTURE.md` | **The Nyuchi Architecture v5.0.0** — the canonical technical architecture. Wins over every other document. The Founder's text, unedited. |   ✅   |

### Community health files (org-wide defaults)

| Path                              | Purpose                                                                                                                                                    | Status |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | :----: |
| `CODE_OF_CONDUCT.md`              | Contributor Covenant 2.1 adopted by reference.                                                                                                             |   ✅   |
| `SECURITY.md`                     | How to privately report vulnerabilities; response commitments; safe-harbor terms.                                                                          |   ✅   |
| `SUPPORT.md`                      | Where users should go for help (Discussions, Issues, Security).                                                                                            |   ✅   |
| `CONTRIBUTING.md`                 | Short contribution health file; links to the full guide in Nyuchi Docs.                                                                                    |   ✅   |
| `CLA.md`                          | Contributor Licence Agreement for substantive contributions to Apache 2.0 infrastructure repos (per NA-02 §4(b)). Licence grant, not copyright assignment. |   ✅   |
| `AGENTS.md`                       | Short pointer to the engineering guide in Nyuchi Docs; also what a repo's own `AGENTS.md` holds.                                                           |   ✅   |
| `.github/copilot-instructions.md` | GitHub Copilot–specific pointer to `AGENTS.md` with the rules Copilot most often gets wrong.                                                               |   ✅   |

### Issue and PR forms

| Path                                         | Purpose                                                             | Status |
| -------------------------------------------- | ------------------------------------------------------------------- | :----: |
| `.github/ISSUE_TEMPLATE/bug_report.yml`      | Default bug report form.                                            |   ✅   |
| `.github/ISSUE_TEMPLATE/feature_request.yml` | Default feature request form.                                       |   ✅   |
| `.github/ISSUE_TEMPLATE/config.yml`          | Routes users from the "New issue" picker to Discussions / Security. |   ✅   |
| `.github/PULL_REQUEST_TEMPLATE.md`           | Default PR template — checklist tied to our contribution standards. |   ✅   |

### Automation config

| Path                             | Purpose                                                                                                                                                                                                                  | Status |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----: |
| `.github/dependabot.yml`         | Dependabot config for _this_ repo (github-actions ecosystem only). Weekly Monday, one grouped PR.                                                                                                                        |   ✅   |
| `.github/dependabot.example.yml` | Full template other repos can copy. Org policy: weekly Monday, one PR per ecosystem with every update bundled — no per-package PR sprawl. Covers github-actions, npm, cargo, pip, and (commented) docker / gitsubmodule. |   ✅   |
| `.github/CODEOWNERS`             | Code-review ownership for _this_ repo. Pairs with `AGENTS.md` so a human is always requested when agents open PRs.                                                                                                       |   ✅   |
| `CODEOWNERS.example`             | Starter template other repos should copy to `.github/CODEOWNERS`, with paths for source, CI, docs, and security-sensitive files.                                                                                         |   ✅   |

### Operational docs

| Path                                       | Purpose                                                                                                                                                                                | Status |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----: |
| `ORG_SETTINGS.md`                          | One-line redirect to [Org settings and rulesets](https://docs.nyuchi.com/engineering/org-settings/) (many repos link to it). Rulesets stay here in `github-rulesets/` and `settings/`. |   ✅   |
| `GOVERNANCE.md`                            | Index of the canonical documents and NA governance, the order of authority, and where the NA documents predate v5.                                                                     |   ✅   |
| `profile/governance/NA-01_CONSTITUTION.md` | Nyuchi Africa corporate constitution — legal identity, purpose, decision rights, IP ownership, divisional structure.                                                                   |   ✅   |
| `profile/governance/NA-02_OPEN_SOURCE.md`  | Open source & contribution governance — licensing posture, sovereignty fallbacks, contribution principles.                                                                             |   ✅   |
| `profile/governance/NA-03_ENGINEERING.md`  | Engineering working agreement — frontier defaults (post-quantum, local-first, edge-native), locked architectural commitments, merge-blocker reference.                                 |   ✅   |
| `.editorconfig`                            | Cross-editor whitespace baseline (LF, 2-space indent, UTF-8) so contributors are consistent before Prettier runs.                                                                      |   ✅   |
| `.github/FUNDING.yml`                      | GitHub Sponsors / funding button configuration.                                                                                                                                        |   ✅   |

### Reusable workflows

The org's CI and policy workflows live here as **reusable workflows
only**. There are no starter templates: every consuming repo writes
a thin caller workflow that references the reusable via
`uses: nyuchi/.github/.github/workflows/<name>.yml@main`. Fixes
propagate to every adopter on the next CI run.

Adopter pattern (paste into `.github/workflows/<name>.yml` in your
repo):

```yaml
name: Lint
on:
  pull_request:
  push:
    branches: [main]
jobs:
  lint:
    uses: nyuchi/.github/.github/workflows/reusable-lint.yml@main
```

Repos with stricter supply-chain requirements should reference the
reusable by commit SHA rather than `@main`.

Lint is the exception: it is already required org-wide through
`org-lint.yml` (see [Adopting lint](https://docs.nyuchi.com/playbooks/adopting-lint/) and
[Org settings and rulesets](https://docs.nyuchi.com/engineering/org-settings/)), so a repo does not add a
`lint.yml` caller of its own.

| Path                                                | Purpose                                                                                                                                                                                      | Status |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----: |
| `.github/workflows/reusable-ci-typescript.yml`      | TypeScript CI for non-monorepo projects (pnpm, tsc, Vitest/Jest, ESLint/Biome). Inputs: `node-version-file`, `typecheck-script`, `lint-script`, `test-script`, `build-script`, `skip-build`. |   ✅   |
| `.github/workflows/reusable-ci-typescript-lib.yml`  | TypeScript library/package CI (non-Next.js). Jobs: `tsc --noEmit`, `lint`, `test`, `build`. Inputs: `node-version-file`, `skip-build`, `working-directory`.                                  |   ✅   |
| `.github/workflows/reusable-ci-nextjs-monorepo.yml` | Turborepo + pnpm CI. Inputs: `tasks`, `node-version-file`. Secrets: `TURBO_TOKEN`, `TURBO_TEAM`.                                                                                             |   ✅   |
| `.github/workflows/reusable-ci-rust-monorepo.yml`   | Cargo workspace CI. Input: `toolchain` (default `stable`).                                                                                                                                   |   ✅   |
| `.github/workflows/reusable-ci-python-monorepo.yml` | uv workspace CI. Convention-based, no inputs.                                                                                                                                                |   ✅   |
| `.github/workflows/reusable-ci-docs-mdx.yml`        | Docs/MDX CI. Inputs: `build-command`, `node-version-file`, `files-glob`.                                                                                                                     |   ✅   |
| `.github/workflows/reusable-codeql.yml`             | CodeQL. Required input: `languages` (JSON array of `{language, build-mode}`).                                                                                                                |   ✅   |
| `.github/workflows/reusable-dependency-review.yml`  | Dependency review. Inputs: `fail-on-severity`, `comment-summary-in-pr`.                                                                                                                      |   ✅   |
| `.github/workflows/reusable-pr-title-lint.yml`      | Conventional-Commits PR title lint. Input: `require-scope`.                                                                                                                                  |   ✅   |
| `.github/workflows/reusable-stale.yml`              | Stale issues + PRs, fully parameterised.                                                                                                                                                     |   ✅   |
| `.github/workflows/reusable-security-scan.yml`      | CodeQL once for every change, in the merge queue, with a gate on new serious findings. Required input: `languages` (JSON array of names).                                                    |   ✅   |
| `.github/workflows/reusable-lint.yml`               | **Strict org-wide lint.** Five blocking jobs: actionlint, JSON validity, prettier, markdownlint, yamllint. No auto-fix. Every repo should call this.                                         |   ✅   |
| `.github/workflows/reusable-sbom.yml`               | CycloneDX SBOM generation (anchore/sbom-action). Attaches SBOM to releases. Required by NA-03 §7.2.                                                                                          |   ✅   |
| `.github/workflows/reusable-release.yml`            | Standard release flow: semver tag validation, SBOM attachment, SHA-256 checksums, SLSA L2 provenance attestation, GitHub Release creation. Covers NA-03 §8.2.                                |   ✅   |
| `.github/workflows/reusable-auto-tag.yml`           | Tags the version a merge carries when it has no tag yet; with `RELEASE_BUMP_TOKEN` the tag starts the repo's release workflows.                                                              |   ✅   |
| `.github/workflows/reusable-trunk-release.yml`      | Tags every merge as the next patch, with a GitHub release. Run by hand it makes a minor or a major. Inputs: `bump`, `tag-prefix`, `create-release`.                                          |   ✅   |
| `.github/workflows/reusable-vercel-go-live.yml`     | Puts a minor or major release live on Vercel, from the build `main` already has. Needs `VERCEL_TOKEN`. Inputs: `projects`, `bump`.                                                           |   ✅   |
| `.github/workflows/reusable-mcp-release.yml`        | Puts an MCP connector on Cloudflare live, only after its new version passed `.github/actions/mcp-check` on its real address. Inputs: `worker`, `settings`, `before`, `direct`.               |   ✅   |
| `.github/workflows/reusable-mcp-watch.yml`          | Runs `.github/actions/mcp-check` on a live MCP connector and keeps one issue open while it fails. Input: `settings`.                                                                         |   ✅   |
| `.github/workflows/reusable-slsa-provenance.yml`    | Standalone SLSA L2 provenance attestation for repos that need to attest artifacts outside the full release flow. Verifiable via `gh attestation verify`.                                     |   ✅   |
| `.github/workflows/scheduled-settings-audit.yml`    | Quarterly drift-detection: opens a GitHub Issue on 1 Jan · 1 Apr · 1 Jul · 1 Oct with a checklist to compare the org settings page against live GitHub state.                                |   ✅   |
| `.github/workflows/reusable-ci-solidity.yml`        | Foundry CI for smart contracts. Jobs: `forge fmt`, `forge build`, `forge test`, `forge coverage` (≥60% line coverage). NA-03 §6.1, §10.4.                                                    |   ✅   |
| `.github/workflows/reusable-openssf-scorecard.yml`  | OpenSSF Scorecard analysis. Runs supply-chain security checks and uploads SARIF results to the GitHub Security tab. Inputs: `publish-results`.                                               |   ✅   |
| `.github/workflows/reusable-ci-container.yml`       | Docker / OCI CI. Jobs: Trivy vulnerability scan, multi-platform build + push (linux/amd64 + arm64), cosign keyless signing. Inputs: `image-name`, `push`, `sign`.                            |   ✅   |
| `.github/workflows/reusable-ci-opentofu.yml`        | OpenTofu / Terraform IaC CI. Jobs: `tofu fmt --check`, `tofu validate`, Trivy IaC scan, `tofu plan` (PR comment). Inputs: `working-directory`, `tofu-version`.                               |   ✅   |
| `.github/workflows/reusable-ci-terraform.yml`       | HashiCorp Terraform CI (fmt, validate, tflint) for repos not using OpenTofu. Inputs: `working-directory`, `terraform-version`, `tflint-version`.                                             |   ✅   |
| `.github/workflows/reusable-ci-docker.yml`          | Dockerfile CI gate: hadolint, image build, Trivy vulnerability scan (SARIF to Security tab). No registry push. Inputs: `dockerfile`, `context`, `image-name`, `trivy-severity`.              |   ✅   |

Legend: ✅ shipped · ⏳ planned

## How GitHub uses this repo

Different artefacts propagate to other repos in different ways.
This matters — "org-wide default" means different things for
different files.

### Auto-propagated by GitHub (no action needed by consuming repos)

- **Community health files** (`CODE_OF_CONDUCT.md`, `CONTRIBUTING.md`,
  `SECURITY.md`, `SUPPORT.md`) at the root of this repository are
  applied as defaults to any **public** repo in the org that doesn't
  have its own copy. See
  [GitHub docs — default community health files][chf].
- **Issue and PR templates** under `.github/` (`ISSUE_TEMPLATE/`,
  `PULL_REQUEST_TEMPLATE.md`) are used by any repo in the org that
  doesn't define its own.

### Referenced at runtime (consuming repo opts in via `uses:`)

- **Reusable workflows** under `.github/workflows/reusable-*.yml`
  are called by other repos via
  `uses: nyuchi/.github/.github/workflows/<name>.yml@main`.
  Changes here propagate on the next workflow run in every
  consuming repo.

### Read by AI agents in this repo only

- **`AGENTS.md`** and **`.github/copilot-instructions.md`** are
  read by agents operating inside _this_ repository. They do NOT
  auto-propagate. Both are short pointers to the engineering guide in
  Nyuchi Docs; a repo carries a short `AGENTS.md` of its own (the
  bootstrap job proposes this one).

### Per-repo configuration (starter templates here, each repo copies)

- **`.github/dependabot.example.yml`** and **`CODEOWNERS.example`**
  are starter templates. Dependabot and CODEOWNERS configuration
  are both per-repo — they do not propagate from `.github`. Each
  repo copies the example to `.github/dependabot.yml` and
  `.github/CODEOWNERS` and adjusts for its stack and teams.

### Operational (applied manually in GitHub's UI)

- **[Org settings and rulesets](https://docs.nyuchi.com/engineering/org-settings/)** (in
  Nyuchi Docs) is the source-of-truth document for settings that live
  in GitHub's web UI: org-wide security features, Actions permissions,
  branch protection, required status checks. It is audited quarterly;
  it is not enforced by any file. The ruleset files are in
  `github-rulesets/` and `settings/`.

## Overriding the defaults

A repository can override any default simply by adding its own file at
the same path. For example, a repo that needs a stricter `SECURITY.md`
can ship its own, and GitHub will use the repo-level one instead of
the one here.

## Contributing to this repo

Changes to org-wide defaults affect every repository. PRs here require
review from an organization maintainer and follow
[`CONTRIBUTING.md`](./CONTRIBUTING.md) like any other repo:
Conventional Commits, signed commits, DCO sign-off, required CI
checks.

[chf]: https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/creating-a-default-community-health-file
