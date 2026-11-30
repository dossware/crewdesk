# crewdesk

[![crewdesk image](https://github.com/dossware/crewdesk/actions/workflows/crewdesk-image.yml/badge.svg)](https://github.com/dossware/crewdesk/actions/workflows/crewdesk-image.yml)
[![License](https://img.shields.io/badge/license-PolyForm_Noncommercial_1.0.0-blue.svg)](LICENSE)

crewdesk is a workspace for persistent AI teammates, maintained by dossware. It has two parts:

- **The desktop app**: a local-first desktop workspace where every AI agent (Codex, Claude, Grok,
  OpenCode, Gemini, Cursor, Cline, Kimi, Devin, GitHub Copilot, Mistral, Hermes and custom ACP
  agents) has its own workspace, conversation and message queue, and agents work together in shared
  channels. It is the [OpenBot](https://github.com/nightly-labs/openbot) desktop app.
- **The crewdesk API**: a REST API for agents, tasks, queues, channels and file metadata that
  stores its data in **PostgreSQL** (or a local SQLite file), ships as the
  `ghcr.io/dossware/crewdesk` image, and is documented with an OpenAPI 3.1 spec.

> [!WARNING]
> Desktop agents run with `danger-full-access` and `approvalPolicy: never`. They can read and modify
> files, run commands, use the network, and control the embedded browser without per-action
> confirmations after the first-launch consent. Run only agents and tasks you trust, keep backups,
> and read [SECURITY.md](SECURITY.md) before use.

## Features

Desktop app:

- Persistent agents, each backed by its own provider session and local workspace, with editable
  instructions, model, reasoning effort and avatar.
- Custom OpenAI-compatible endpoints and custom ACP agents, with detection of local model servers
  (Ollama, LM Studio) and installed agents.
- FIFO message queues with pause, resume, cancellation and crash-safe persistence.
- Agent-to-agent messages, replies, reactions, images and managed file transfers.
- Shared channels with one task owner, explicit delegation and shared history.
- A persistent embedded browser that agents can open, inspect and control, and optional Computer
  Use on macOS, Windows and Linux.
- Per-agent context monitoring with automatic compaction before a thread fills the model window.

crewdesk API:

- `/api/v1` resources for agents, agent tasks, per-agent FIFO queues (pause, resume, claim; safe
  with many workers), agent-to-agent messages, channels with members, messages and tasks, and
  attachment metadata.
- PostgreSQL (19 in compose and CI) when `DATABASE_URL` is set, otherwise a local SQLite file. Migrations run on start.
- `/healthz` with a database check, strict validation, one JSON error shape, optional bearer-token
  auth and CORS.
- OpenAPI 3.1 spec served with interactive docs at `/docs`.
- Read-only import of agents, tasks and channels from a desktop `openbot.db`.

## Quick start

### crewdesk API with Docker and PostgreSQL

```bash
git clone https://github.com/dossware/crewdesk.git
cd crewdesk
export API_TOKEN=$(openssl rand -hex 24)
docker compose -f apps/crewdesk-api/docker-compose.yml up -d
curl http://127.0.0.1:8787/healthz
```

Open `http://127.0.0.1:8787/docs` for the interactive API docs. Add `--build` to build the image from
your checkout instead of pulling it.

The database is PostgreSQL 19 (`postgres:19.0-alpine`). If you ran the earlier PostgreSQL 17 compose
setup, its data stays in the old volume: see
[Upgrade from PostgreSQL 17](docs/API.md#upgrade-from-postgresql-17) to move it.

### crewdesk API image

The image is private. Log in to GitHub Container Registry with a token that has `read:packages`,
then run it against your PostgreSQL:

```bash
docker login ghcr.io -u <github-user>
docker run -d --name crewdesk -p 127.0.0.1:8787:8787 \
  -e DATABASE_URL=postgres://user:password@db-host:5432/crewdesk \
  -e API_TOKEN=<a long random token> \
  ghcr.io/dossware/crewdesk:0.1.0
```

Tags: `0.1.0`, `0.1` and `latest` (amd64 and arm64). Without `DATABASE_URL` the container keeps a
SQLite file in its `/data` volume. All settings are in [docs/API.md](docs/API.md#configuration).

### crewdesk API from source

```bash
bun install --frozen-lockfile
bun run crewdesk:start                      # SQLite in apps/crewdesk-api/data/crewdesk.db
DATABASE_URL=postgres://... bun run crewdesk:start
bun run test:crewdesk                       # tests
```

### Desktop app from source

Requirements: [Bun](https://bun.sh/) 1.4.2, Node.js 24 (the version in `.nvmrc`), and at least one
supported agent CLI, such as Codex or Claude.

```bash
git clone https://github.com/dossware/crewdesk.git
cd crewdesk
bun install --frozen-lockfile
bun run codex:doctor
bun run dev
```

crewdesk does not publish desktop installers. The desktop app, its data folders and its CLI still use
the OpenBot name, and its optional account, remote-access and hosted-server features use services
run by the OpenBot project. See the [desktop app reference](docs/desktop-app.md) for providers,
commands, local data and network boundaries.

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/API.md](docs/API.md) | crewdesk API: endpoints, examples, configuration, PostgreSQL, Docker, releases. |
| [apps/crewdesk-api/openapi.yaml](apps/crewdesk-api/openapi.yaml) | OpenAPI 3.1 spec of the crewdesk API. |
| [docs/README.md](docs/README.md) | Index of all documentation. |
| [docs/desktop-app.md](docs/desktop-app.md) | Desktop app: providers, commands, local data, network boundaries. |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Desktop app architecture and module rules. |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Desktop app troubleshooting, reset and uninstall. |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to work on this repository. |
| [SECURITY.md](SECURITY.md) | How to report a vulnerability. |
| [SUPPORT.md](SUPPORT.md) | Where to get help. |
| [README.th.md](README.th.md) | สรุปภาษาไทย |

## Releases

crewdesk API releases use `crewdesk-v*` tags, for example `crewdesk-v0.1.0`. Publishing a release
runs the [crewdesk image workflow](.github/workflows/crewdesk-image.yml), which tests the API against
PostgreSQL and pushes `ghcr.io/dossware/crewdesk`. See
[GitHub Releases](https://github.com/dossware/crewdesk/releases) and
[docs/API.md](docs/API.md#release-and-image).

## License and credits

crewdesk is based on **[OpenBot](https://github.com/nightly-labs/openbot)** by Synthetify Labs
spółka z ograniczoną odpowiedzialnością (`nightly-labs/openbot` on GitHub). The desktop app is OpenBot's code; the
crewdesk API (`apps/crewdesk-api`) and its image workflow were added in this repository.

Copyright 2026 Synthetify Labs spółka z ograniczoną odpowiedzialnością.

The code is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may use, modify
and distribute it for permitted noncommercial purposes. Commercial use requires a separate license
from the copyright owner. See [NOTICE](NOTICE) for attribution and third-party notices.

crewdesk is an independent project. It is not affiliated with, endorsed by, or sponsored by
Synthetify Labs, the OpenBot project, OpenAI, Anthropic, xAI or any other provider named here. Product names
are used only to describe compatibility.
