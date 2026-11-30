# crewdesk documentation

crewdesk has two parts: the **crewdesk API** (`apps/crewdesk-api`), a REST API on PostgreSQL or
SQLite, and the **desktop app**, which is [OpenBot](https://github.com/nightly-labs/openbot) with its
code unchanged. Start with the [project README](../README.md).

## Naming

Only the markdown docs use the crewdesk name. The code keeps the upstream names, so the docs for the
desktop app and its services still say OpenBot where they describe the code:

- the app name, binaries, data folders (such as `~/.config/OpenBot`), the `openbot` CLI, the
  `openbot://` links, `OPENBOT_*` variables and the `@openbot/*` packages;
- the `openbot.run` services (account, mobile relay, plugin catalog, analytics, updates). The OpenBot
  project runs them; dossware does not;
- the desktop installers and the `ghcr.io/nightly-labs/openbot` server image, which come from the
  upstream OpenBot releases.

The pages about the desktop app, its services and its release process describe the OpenBot project's
setup as inherited, unless a page says otherwise.

## crewdesk API

| Page | What it covers |
| --- | --- |
| [API.md](API.md) | Run with Docker, configuration, endpoints, errors and curl examples. |
| [advanced.md](advanced.md) | From source, SQLite, import, PostgreSQL upgrades, tests and releases. |
| [apps/crewdesk-api](../apps/crewdesk-api/README.md) | Running and testing the API, and its source files. |
| [RELEASING.md](RELEASING.md#crewdesk-api-releases) | `crewdesk-v*` releases and the `ghcr.io/dossware/crewdesk` image. |

## Desktop app

| Page | What it covers |
| --- | --- |
| [desktop-app.md](desktop-app.md) | What works, install, development, commands and local data. |
| [TROUBLESHOOTING.md](TROUBLESHOOTING.md) | Setup problems, safe reset and uninstall, reporting a bug. |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Processes, data flow and the [architecture pages](architecture/structure.md). |
| [glossary.md](glossary.md) | Terms used in the code and the docs. |
| [development-checks.md](development-checks.md) | The checks that run locally and in CI. |
| [i18n.md](i18n.md) | Translations. |
| [ui-foundation.md](ui-foundation.md) | UI components and styles. |

## Servers and hosting (inherited from OpenBot)

[self-hosted-server.md](self-hosted-server.md), [self-hosting.md](self-hosting.md),
[docker.md](docker.md), [hosted-servers.md](hosted-servers.md),
[multi-tenant-hosting.md](multi-tenant-hosting.md), [aws-ecs.md](aws-ecs.md), [umbrel.md](umbrel.md),
[web-client.md](web-client.md), [remote-session-deployment.md](remote-session-deployment.md).

## Integrations (inherited from OpenBot)

[messaging.md](messaging.md), [automation.md](automation.md), [webhooks.md](webhooks.md),
[status-webhooks.md](status-webhooks.md), [plugin-distribution.md](plugin-distribution.md),
[provider-terms.md](provider-terms.md), [provider-live-e2e.md](provider-live-e2e.md).

## Project

[CONTRIBUTING.md](../CONTRIBUTING.md), [SECURITY.md](../SECURITY.md), [SUPPORT.md](../SUPPORT.md),
[CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md), [CHANGELOG.md](../CHANGELOG.md),
[PRIVACY.md](../PRIVACY.md), [LICENSE](../LICENSE), [NOTICE](../NOTICE).
