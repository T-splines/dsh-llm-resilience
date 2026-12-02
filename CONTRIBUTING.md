# Contributing

Thanks for taking a look. This project is test-first and deliberately has no runtime
dependencies.

## Development

Requirements: Node.js 20+.

```bash
git clone https://github.com/T-splines/dsh-llm-resilience.git
cd dsh-llm-resilience
npm install   # installs the public DSH peer packages used by the tests, plus `yaml` (one test parses cordis.patch.yml)
npm test
```

The tests use `node --test` and local fakes; no DSH instance is required for the unit suite.
End-to-end smoke instructions are in [DESIGN.md](DESIGN.md).

### Verifying the settings page in a real browser

The settings card is CSS, and its bugs are box-model bugs (a `gap` on a `display:block`
section, an `<input>` left as `content-box`, a token that does not exist in the host theme).
`node --test` cannot see any of that. Before shipping a change to `lib/client.js`:

```bash
# 1. an isolated DSH_HOME with this working tree linked in — never your real profile
scripts/ui-host.sh start                 # prints http://127.0.0.1:8787/?token=…

# 2. Playwright: zh-CN/en-US × light/dark, theme via Settings → General → Appearance.
#    Fails on console errors, horizontal overflow, missing --dsw-* tokens; replays an edit→save→reload.
PLAYWRIGHT_MODULE=/path/to/node_modules/playwright \
  node scripts/ui-shot.mjs "$(scripts/ui-host.sh url)" ui-shots
#    (or `npm install && npx playwright install chromium` and drop PLAYWRIGHT_MODULE)

scripts/ui-host.sh stop
```

`npm run test:ui` does all three steps. Screenshots and `report.json` land in `ui-shots/`
(git-ignored) — look at them, do not just read the exit code.

## Pull requests

- Keep one logical change per commit. Use `feat:` / `fix:` / `test:` / `docs:` /
  `chore:` prefixes and explain *why* in the message.
- Add a regression test for every bug fix, especially for streaming, replay and breaker
  state. The tests pin contracts, not incidental implementation details.
- Do not add runtime dependencies without discussing it first.
- Update `CHANGELOG.md` for user-visible changes and keep the top version in sync with
  `package.json`.


## Reporting a bug you found

Open an issue on this repository rather than keeping it in a chat log — the
[bug report template](.github/ISSUE_TEMPLATE/bug_report.yml) asks for the four
details that decide most cases, and the exchange/probe diagnostics in the section
above are what turn "the publish failed" into a specific cause.

## Releasing

npm has retired legacy (classic) tokens: since November 2025 only granular access
tokens work, and granular tokens expire (90 days by default). A local `~/.npmrc`
token silently dying is what produced the 2026-11-24 release failure, so this
repository publishes through **OIDC trusted publishing** from GitHub Actions and
keeps no token anywhere.

The whole flow is: bump `package.json` + fold the `[Unreleased]` section of
`CHANGELOG.md` into `[X.Y.Z]`, commit, tag `vX.Y.Z`, push the tag.
`.github/workflows/publish.yml` does the rest: tests, version gate, OIDC publish, and
the GitHub Release. It refuses to publish when the tag, `package.json` and the first
`## [` section of the CHANGELOG disagree.

`publish.yml` is **the same file byte for byte** in the three `@magic6/dsh-*`
repositories (`dsh-llm-resilience`, `dsh-compaction-policy-engine`,
`dsh-web-fallback-chain`); the package name is read from `package.json`. Change it in
all three or not at all — `diff` between the copies must stay empty.

```bash
# 1. version + changelog in one commit
npm version patch --no-git-tag-version   # or edit package.json by hand
$EDITOR CHANGELOG.md
git commit -am "release: v$(node -p "require('./package.json').version")"

# 2. tag and push — the tag is what triggers the publish workflow
git tag "v$(node -p "require('./package.json').version")"
git push origin main --tags
```

One-time manual setup (cannot be automated, needs 2FA on npmjs.com):

> npmjs.com → Packages → `@magic6/dsh-llm-resilience` → Settings →
> Trusted publishing → Add publisher
>
> - Provider: **GitHub Actions**
> - Organization or user: `T-splines`
> - Repository: `dsh-llm-resilience`
> - Workflow filename: `publish.yml`
> - Environment: leave empty
>
> **The first successful publish must happen within 2 days** of creating the
> configuration, otherwise it expires and has to be recreated.

Verify afterwards without guessing:

```bash
npm view @magic6/dsh-llm-resilience version            # the new version is visible
curl -s https://registry.npmjs.org/@magic6%2Fdsh-llm-resilience | \
  jq -r '.time["<version>"]'                            # publish timestamp
```

`npm whoami` is **not** a health check for this setup: trusted publishing never
issues a user-scoped token, and npm's own docs say to verify permissions with the
operation you actually intend to perform.

### Debugging a failed publish

GitHub does not let a non-admin download Actions logs over the API (`403 Must have
admin rights`), and this machine has no `gh` CLI. The workflow therefore echoes the
decisive npm line as a check-run annotation, which *is* publicly readable:

```bash
SHA=$(git rev-parse HEAD)
curl -s "https://api.github.com/repos/T-splines/dsh-llm-resilience/commits/$SHA/check-runs" \
  | jq -r '.check_runs[] | "\(.name): \(.conclusion)"'
RUN=$(curl -s "https://api.github.com/repos/T-splines/dsh-llm-resilience/actions/runs?per_page=1" | jq -r '.workflow_runs[0].id')
JOB=$(curl -s "https://api.github.com/repos/T-splines/dsh-llm-resilience/actions/runs/$RUN/jobs" | jq -r '.jobs[0].id')
curl -s "https://api.github.com/repos/T-splines/dsh-llm-resilience/check-runs/$JOB/annotations" \
  | jq -r '.[] | select(.annotation_level=="failure") | .message'
```

Reading the message: `E404`/`E403` with "not permitted" almost always means the trusted
publisher is missing `npm publish` under *Allowed actions*, or the workflow filename in
the npmjs form does not match `publish.yml` exactly.

The workflow also POSTs the OIDC token straight to the endpoint npm itself uses
(`/-/npm/v1/oidc/token/exchange/package/<name>`) and prints the registry's answer for
**all three** `@magic6` packages. That single probe splits the otherwise identical
failures apart:

| Exchange result | Meaning |
|:--|:--|
| `200` + token | the OIDC chain and the trusted publisher both match |
| `404 {"message":"OIDC token exchange error - package not found"}` | npm could not match this package to the token — **either** no trusted publisher record **or** a `sub` claim the registry cannot match. Use `immutable_subject` to tell them apart (below) |
| `401 unauthorized` | the OIDC token itself was rejected (audience, permissions, self-hosted runner) |

`404 ... package not found` is the one that wasted an hour here: the message says
"package not found" but the package is on the registry and public. `left-pad` — a package
that certainly has no trusted publisher — returns the identical 404, which confirms the
string means "no match", not "no such package", but it does **not** distinguish the two
causes. The `sub claim =>` annotation does:

```json
{"sub":"repo:T-splines@95456842/dsh-llm-resilience@1459101202:ref:refs/tags/v0.5.6","immutable_subject":true}
```

Since 15 July 2026 GitHub issues *immutable subject claims* for new repositories:
`repo:OWNER@<id>/REPO@<id>:ref:...` instead of `repo:OWNER/REPO:ref:...`. npm's registry
could not match the immutable form against trusted-publisher records created before it
stored repository IDs, and answers with the same "package not found" body
([npm/cli#9969](https://github.com/npm/cli/issues/9969), open, Priority 1). Every
`T-splines/*` repo created on or after that date is affected; older ones (for example
`T-splines/AI_Reader`) still carry `immutable=False` and publish through OIDC fine.

It cannot be switched off from the repository: `PUT
/repos/{owner}/{repo}/actions/oidc/customization/sub` with
`{"use_default":false,"use_immutable_subject":false}` answers `201` with an empty body and
a follow-up `GET` still reports `true`.

When `immutable_subject` is `true` and the exchange 404s, the cause is the **age of the
npm record**: a trusted publisher added before npm stored repository IDs has nothing to
match the immutable `sub` against. Re-checking the form is wasted effort; delete the
publisher on npmjs.com and add it again (npm now records the IDs). That is exactly how
`dsh-compaction-policy-engine` went from 404 to `201` on 2026-11-28; as of 2026-12-02
`dsh-llm-resilience` and `dsh-web-fallback-chain` still return 404 for this reason.
Until a record is recreated, publishing from a laptop with the Keychain token
(`scripts/npm-publish-keychain.sh`) is the fallback — and the workflow, finding the
version already on npm, skips the publish step but **still creates the GitHub Release**.

When `immutable_subject` is `false`, confirm the settings with
`npm trust list @magic6/<name>` (npm ≥ 11.15, needs an interactive `npm login`), which
prints the exact repository, workflow filename and environment npm has on file —
compare those three strings with what the workflow's OIDC claims say.
