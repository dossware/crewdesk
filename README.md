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
- OpenAPI 3.1 spec at `/openapi.json` (and `/openapi.yaml`), served with Scalar docs at `/docs`. JSON field names are snake_case.
- Read-only import of agents, tasks and channels from a desktop `openbot.db`.

## Quick start (crewdesk API with Docker)

### 1. Docker Compose (API and PostgreSQL 19)

Save as `docker-compose.yml`:

```yaml
services:
  crewdesk-db:
    image: postgres:19.0-alpine
    environment:
      POSTGRES_USER: crewdesk
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD}
      POSTGRES_DB: crewdesk
    volumes:
      - crewdesk-db:/var/lib/postgresql # PostgreSQL 18+ images: mount the parent, not .../data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U crewdesk -d crewdesk"]
      interval: 5s
      timeout: 3s
      retries: 20
    restart: unless-stopped

  crewdesk-api:
    image: ghcr.io/dossware/crewdesk:0.1.0
    depends_on:
      crewdesk-db:
        condition: service_healthy
    environment:
      DATABASE_URL: postgres://crewdesk:${POSTGRES_PASSWORD}@crewdesk-db:5432/crewdesk
      API_TOKEN: ${API_TOKEN:?set API_TOKEN}
    ports:
      - "127.0.0.1:8787:8787"
    restart: unless-stopped

volumes:
  crewdesk-db:
```

```bash
docker login ghcr.io -u <github-user>   # the image is private: use a token with read:packages
printf 'POSTGRES_PASSWORD=%s\nAPI_TOKEN=%s\n' "$(openssl rand -hex 16)" "$(openssl rand -hex 24)" > .env
docker compose up -d
curl http://127.0.0.1:8787/healthz
```

Migrations run when the API starts. Coming from the earlier PostgreSQL 17 compose setup? See
[Upgrade from PostgreSQL 17](docs/advanced.md#upgrade-from-postgresql-17).

### 2. `docker run` with your own PostgreSQL

```bash
docker run -d --name crewdesk -p 127.0.0.1:8787:8787 \
  -e DATABASE_URL=postgres://user:password@db-host:5432/crewdesk \
  -e API_TOKEN=<at least 16 random characters> \
  ghcr.io/dossware/crewdesk:0.1.0
```

Without `DATABASE_URL` the container keeps a SQLite file in its `/data` volume (add
`-v crewdesk-data:/data` to keep it).

### 3. Dockerfile

Extend the published image to bake in your own defaults:

```dockerfile
FROM ghcr.io/dossware/crewdesk:0.1.0
ENV CORS_ORIGIN=https://your-web-app.example \
    MAX_BODY_BYTES=4194304
```

To build the image from source instead, use
[`apps/crewdesk-api/Dockerfile`](apps/crewdesk-api/Dockerfile) from the repository root:

```bash
docker build -f apps/crewdesk-api/Dockerfile -t crewdesk .
```

### 4. Environment

| Variable | Default in the image | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | empty | `postgres://` URL. Empty keeps data in SQLite at `SQLITE_PATH`. |
| `API_TOKEN` | empty | At least 16 characters. When set, `/api/*` needs `Authorization: Bearer <API_TOKEN>`. Set it whenever other machines can reach the port. |
| `CORS_ORIGIN` | empty | Value of `Access-Control-Allow-Origin`. Empty sends no CORS headers. |
| `MAX_BODY_BYTES` | `1048576` | Largest request body. |
| `PORT` | `8787` | Listen port. |
| `HOST` | `0.0.0.0` | Listen address. |
| `SQLITE_PATH` | `/data/crewdesk.db` | SQLite file when `DATABASE_URL` is empty. |

### 5. API docs

- Interactive docs: `http://127.0.0.1:8787/docs` on a running server (Scalar); the spec is at
  `/openapi.json` and `/openapi.yaml` (all without auth).
- Spec in the repository: [`apps/crewdesk-api/openapi.yaml`](apps/crewdesk-api/openapi.yaml).
- Endpoint list and curl examples: [docs/API.md](docs/API.md).

Running from source, SQLite, importing from the desktop app and tests:
[docs/advanced.md](docs/advanced.md).

### 6. Web workspace

The web workspace is a browser page for teammates, tasks and channels. It uses this API.

```bash
bun run crewdesk:start
bun run crewdesk:web
```

Open `http://127.0.0.1:5179`. Leave the server address empty. That uses this page. When `API_TOKEN` is set, paste the token and choose **Open workspace**. Details: [apps/crewdesk-web/README.md](apps/crewdesk-web/README.md).

## Desktop app from source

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

## Self-hosted web client (Docker)

Run your own sign-in service, browser client, Signal and OpenBot server, with no openbot.run
account. The services are profiles in
[`apps/crewdesk-api/docker-compose.yml`](apps/crewdesk-api/docker-compose.yml):

| Service | Image | What it does |
| --- | --- | --- |
| `crewdesk-web` | `ghcr.io/dossware/crewdesk-web` | Email-code sign-in, accounts, server directory and the browser client at `/app` (OpenBot `apps/auth-api` on workerd, data in a volume). |
| `crewdesk-signal` | `ghcr.io/dossware/crewdesk-signal` | Signal: relays WebRTC set-up between browsers and servers (`remote/api`). |
| `crewdesk-host` | `ghcr.io/nightly-labs/openbot:0.81.2` | An OpenBot server signed in to `crewdesk-web` (profile `host`). |
| `crewdesk-turn` | `ghcr.io/dossware/crewdesk-turn` | coturn, for WebRTC through NAT (profile `turn`). |

```bash
cat > apps/crewdesk-api/.env <<ENV
REMOTE_AUTH_WEBHOOK_SECRET=$(openssl rand -hex 32)
REMOTE_SESSION_SECRET=$(openssl rand -hex 32)
TURN_SHARED_SECRET=$(openssl rand -hex 32)
AUTH_EXPOSE_DEVELOPMENT_CODE=true
ENV
docker compose -f apps/crewdesk-api/docker-compose.yml --profile web --profile host up -d
```

Open `http://localhost:3100/app` and sign in. With `AUTH_EXPOSE_DEVELOPMENT_CODE=true` the code is
shown on the page instead of sent by email; use it only for a local test. Then sign the server in
to your account with a one-time claim:

```bash
docker compose -f apps/crewdesk-api/docker-compose.yml exec crewdesk-web \
  sh -c "sed -n \"s/^SERVER_CLAIMS_ADMIN_TOKEN='\\(.*\\)'\$/Authorization: Bearer \\1/p\" /data/generated.env" > claims.header
printf '{"email":"%s"}' you@example.com |
  curl -fsS -X POST http://127.0.0.1:3100/v2/admin/server-claims -H @claims.header \
    -H 'content-type: application/json' --data-binary @- |
  sed -n 's/.*"claim":"\([A-Za-z0-9_-]*\)".*/\1/p' |
  docker compose -f apps/crewdesk-api/docker-compose.yml exec -T crewdesk-host openbot login --claim --name my-server
```

| Variable | Needed | Meaning |
| --- | --- | --- |
| `REMOTE_AUTH_WEBHOOK_SECRET` | yes | Shared by `crewdesk-web` and `crewdesk-signal` (at least 32 bytes). |
| `REMOTE_SESSION_SECRET`, `TURN_SHARED_SECRET` | yes | Signal secrets (at least 32 bytes). `TURN_SHARED_SECRET` is also coturn's. |
| `CREWDESK_PUBLIC_URL` | on a server | The exact address in the browser's address bar, scheme and port included, such as `https://crewdesk.example.com`. Default `http://localhost:3100`. |
| `CREWDESK_SIGNAL_URL` | on a server | Signal address for browsers and servers, such as `wss://crewdesk.example.com/v1/signal`. Default `ws://127.0.0.1:8081/v1/signal`. |
| `CREWDESK_BIND_ADDRESS` | no | Where ports 3100 and 8081 listen. Default `127.0.0.1` (this machine only); `0.0.0.0` opens them to the network. |
| `CREWDESK_DOMAIN` | for `https` | Domain for the `https` profile (Caddy with Let's Encrypt), such as `crewdesk.example.com` or `203-0-113-7.sslip.io`. |
| `EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, `EMAIL_SMTP_USERNAME`, `EMAIL_SMTP_PASSWORD`, `EMAIL_FROM` | for email | Your SMTP account. Only implicit TLS on port 465 works. |
| `AUTH_EXPOSE_DEVELOPMENT_CODE` | no | `true` shows sign-in codes on the page instead of sending email. Never in production. |
| `TURN_PUBLIC_IP`, `TURN_HOST`, `TURN_ALLOW_PRIVATE_PEERS` | for `turn` | The relay's public IP, the address Signal hands out, and LAN relaying. |
| `CREWDESK_HOST_IMAGE`, `CREWDESK_HOST_AUTH_URL`, `CREWDESK_HOST_SIGNAL_URL` | no | Another OpenBot server image, or account and Signal addresses for a server elsewhere. |

On a server, use HTTPS. With a domain (or `<ip-with-dashes>.sslip.io` for a bare IP address) that
points at the machine and ports 80 and 443 open, add to `.env`:

```bash
CREWDESK_DOMAIN=203-0-113-7.sslip.io
CREWDESK_PUBLIC_URL=https://203-0-113-7.sslip.io
CREWDESK_SIGNAL_URL=wss://203-0-113-7.sslip.io/v1/signal
REMOTE_TRUST_PROXY=true
```

and start with `--profile web --profile host --profile https`. Plain HTTP on an IP address
(`CREWDESK_BIND_ADDRESS=0.0.0.0`, `CREWDESK_PUBLIC_URL=http://203.0.113.7:3100`) is enough to try
signing in, but codes and session cookies cross the network unencrypted, and the OpenBot app only
connects to a Signal address that is `wss:`, loopback or a private network address.

`crewdesk-web` makes the ticket keys and its admin tokens on the first start and keeps them in its
volume (`/data/generated.env`). Limits:

- The defaults are for one machine. For other computers and phones, put both services behind HTTPS
  (for example `https://crewdesk.example.com` and `wss://crewdesk.example.com/v1/signal` through a
  reverse proxy), set `CREWDESK_PUBLIC_URL` and `CREWDESK_SIGNAL_URL` to them, run `crewdesk-turn`
  on a public IP, and start remote OpenBot servers with `OPENBOT_AUTH_API_URL` and
  `OPENBOT_REMOTE_SIGNAL_URL` (see [docs/self-hosting.md](docs/self-hosting.md#4-start-the-app)).
  The OpenBot app accepts only HTTPS, `wss:` or loopback addresses.
- Billing, hosted servers, Slack, Discord, Telegram, GitHub and phone push
  stay off: they need OpenBot's own accounts. The phone app's email sign-in always uses openbot.run.
- `crewdesk-host` runs the upstream OpenBot release image. Building it needs an OpenBot AppImage
  ([docker/Dockerfile](docker/Dockerfile)).

## Documentation

| Document | What it covers |
| --- | --- |
| [docs/API.md](docs/API.md) | crewdesk API with Docker: run, configure, endpoints, curl examples. |
| [docs/advanced.md](docs/advanced.md) | crewdesk API from source, SQLite, import, PostgreSQL upgrades, tests, releases. |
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
[docs/advanced.md](docs/advanced.md#release-and-image).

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
