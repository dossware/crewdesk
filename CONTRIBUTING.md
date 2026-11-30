# Contributing to crewdesk

Thanks for helping improve crewdesk. This repository holds the crewdesk desktop app (based on
OpenBot) and the crewdesk API (`apps/crewdesk-api`). Pull requests with clear verification are the
easiest to review.

## Before opening an issue

- Use an issue form, and search existing issues first.
- Use the private process in [SECURITY.md](SECURITY.md) for vulnerabilities.
- Remove credentials, private file paths, conversation contents and personal data from diagnostics.
- For a desktop bug, give the platform, the app version, the operating system, the provider and its
  CLI version, the exact steps, and the expected and actual results.
- For a crewdesk API bug, give the image tag or commit, the store (PostgreSQL version or SQLite), the
  request, and the response with its `error.code`.

## crewdesk API

The API lives in `apps/crewdesk-api` and is documented in [docs/API.md](docs/API.md).

```bash
bun install --frozen-lockfile
bun run --cwd apps/crewdesk-api typecheck
bunx biome check apps/crewdesk-api
TEST_DATABASE_URL=postgres://user:pass@127.0.0.1:5432/postgres bun run test:crewdesk
```

- Keep `apps/crewdesk-api/openapi.yaml` in step with the routes: a test fails when they differ.
- Add schema changes as a new migration in `src/migrations.ts`. Never edit a migration that shipped.
- Run the tests on PostgreSQL as well as SQLite before you send a change to the store. CI uses
  PostgreSQL 19 (`postgres:19.0-alpine`); [docs/advanced.md](docs/advanced.md#tests) shows how to start the same
  server with Docker.

## Development setup

```bash
git clone https://github.com/dossware/crewdesk.git
cd crewdesk
bun install --frozen-lockfile
bun run check
bun run dev
```

Coding agents skip `bun run check`: see [AGENTS.md, Checks](AGENTS.md#checks).

The supported toolchain is pinned in `package.json`. Use stable Bun 1.4.2, TypeScript 7, Vite 7, and the
existing Biome configuration. Biome is the only lint and format tool. Do not add a second linter,
Prettier, a second state library, or a UI kit without first discussing the architectural cost.
The Biome configuration also loads the repository-owned GritQL rules in
`tools/biome/anti-slop/rules`. Fix these findings at the domain boundary. Do not suppress a rule or
replace a concrete contract with a broad dictionary type.

Biome's `suspicious/noImportCycles` rejects circular imports across the whole repository, so runtime
imports point in one direction. When two modules need each other, move the shared piece into a third
module both can import — as `features/conversation/conversation-controller-context.tsx` does for the
conversation controller, and `features/team/team-typing.ts` for the one IPC call two differently
scoped owners both need.
Type-only imports (`import type`) are erased by the compiler and stay allowed in both directions.

## Pull requests

1. Create a branch from `main`.
2. Test behavior changes and reproduced bugs as [AGENTS.md, Tests](AGENTS.md#tests) describes.
3. Run `bun run check` for desktop changes, and the crewdesk API checks above for API changes.
4. Describe user-visible changes, risks and manual verification in the pull request. Link the issue
   that the pull request closes.
5. Add release notes in [`changelog.d/`](changelog.d/README.md) for a change that users can see.

Do not commit generated `out`, `dist`, coverage, local browser profiles, Electron `userData`, CLI
state, `.env` files, credentials, real conversations or user attachments.

## Security-sensitive changes

Preserve the following boundaries, and their tests where they exist:

- Electron sandboxing, context isolation, navigation policy, and IPC sender validation.
- Attachment realpath, MIME, size, quota, and managed-protocol checks.
- Queue serialization, idempotency, crash reconciliation, and atomic persistence.
- The browser tabs' page preload (`src/preload/browser-page.ts`): it only changes page values in the
  page world. It has no IPC and exposes no world, so a page gets no `window.openbot` and no path to
  main. `scripts/verify-preload-bundle.ts` checks this.
- Secret redaction and agent child-process cleanup.

Full agent access is intentional today, but new privileges or network surfaces still require an
explicit threat-model note in the pull request.

## Translations

English is the source text. A French or Japanese catalog can be partial: a key it does not have
shows in English. To add a key, a translation or a language, follow [docs/i18n.md](docs/i18n.md) and
run `bun run i18n:check`.

## Dependencies

Prefer the platform and existing dependencies. A new runtime dependency should remove more
complexity than it adds, have a compatible open-source license, and be justified in the pull request.

Bun does not resolve a version that is less than 3 days old (`minimumReleaseAge` in `bunfig.toml`),
and Dependabot waits the same time. Only the packages in `minimumReleaseAgeExcludes` are excluded. Only the packages in `trustedDependencies` in `package.json` can
run install scripts. If a new dependency needs its install script, add it to that list and give the
reason in the pull request. `bun pm untrusted` shows the blocked scripts.

## Licensing

crewdesk is based on OpenBot and is licensed under the
[PolyForm Noncommercial License 1.0.0](LICENSE); see the [README](README.md#license-and-credits).

A contribution must be your original work, or you must identify the source and the license of the
material that you did not write. Do not submit copied UI assets, proprietary code, private plugin
binaries, or material whose license is unclear.

Community behavior is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).
