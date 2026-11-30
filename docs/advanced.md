# crewdesk API: advanced

Everything beyond the Docker quick start in the [README](../README.md#quick-start-crewdesk-api-with-docker)
and [API.md](API.md).

## Compose file in this repository

[`apps/crewdesk-api/docker-compose.yml`](../apps/crewdesk-api/docker-compose.yml) works like the
quick-start example, but it pulls `ghcr.io/dossware/crewdesk:latest`, makes `API_TOKEN` optional, has a
default `POSTGRES_PASSWORD` (`crewdesk-local`), keeps the database in the volume `crewdesk-db-19`, and
`--build` builds the API image from your checkout.

```bash
export API_TOKEN=$(openssl rand -hex 24)
docker compose -f apps/crewdesk-api/docker-compose.yml up -d            # pulls ghcr.io/dossware/crewdesk:latest
docker compose -f apps/crewdesk-api/docker-compose.yml up -d --build    # builds from this checkout
```

Set `POSTGRES_PASSWORD` before you keep real data in it.

## Run from source (Bun)

```bash
bun install --frozen-lockfile
bun run crewdesk:start                     # SQLite in apps/crewdesk-api/data/crewdesk.db
DATABASE_URL=postgres://... bun run crewdesk:start
```

The server applies pending migrations when it starts. `bun run --cwd apps/crewdesk-api migrate`
applies them without starting the server.

## SQLite

Without `DATABASE_URL` the API keeps its data in one SQLite file: `SQLITE_PATH`, by default
`./data/crewdesk.db` from source and `/data/crewdesk.db` (the `/data` volume) in the image.
`SQLITE_PATH=:memory:` keeps nothing. SQLite suits one server; use PostgreSQL when several API
servers or workers share the data.

## Database

Tables: `agents`, `agent_queues`, `agent_tasks`, `messages`, `channels`, `channel_members`,
`channel_tasks`, `channel_messages`, `attachments`, and `schema_migrations`. Both stores have the
same tables and columns; PostgreSQL uses `TIMESTAMPTZ` and `BOOLEAN` where SQLite uses ISO-8601 text
and 0/1. Migrations live in `apps/crewdesk-api/src/migrations.ts`. Each runs once inside one
transaction with its marker row, and PostgreSQL takes an advisory lock so two servers that start
together do not race. Never edit a shipped migration: append the next version.

The compose file and CI use PostgreSQL 19 (`postgres:19.0-alpine`). The test suite also passes on
PostgreSQL 17, so an existing PostgreSQL 17 server keeps working with `DATABASE_URL`.

## Upgrade from PostgreSQL 17

Before PostgreSQL 19, the compose file ran `postgres:17-alpine` with the volume `crewdesk-db` mounted at
`/var/lib/postgresql/data`. PostgreSQL 18 and later images keep the cluster in
`/var/lib/postgresql/<major>/docker` and expect the volume at `/var/lib/postgresql`, and a major
version cannot open the data files of another. So the compose file now uses a new volume,
`crewdesk-db-19`, and does not touch the old one. A first start creates an empty PostgreSQL 19
database. To bring your data across, dump it from PostgreSQL 17 and restore it into 19.

1. Dump the PostgreSQL 17 database. If your checkout still has the PostgreSQL 17 compose file:

   ```bash
   docker compose -f apps/crewdesk-api/docker-compose.yml stop crewdesk-api
   docker compose -f apps/crewdesk-api/docker-compose.yml exec -T crewdesk-db \
     pg_dump -U crewdesk -d crewdesk -Fc > crewdesk-pg17.dump
   docker compose -f apps/crewdesk-api/docker-compose.yml down
   ```

   If you already updated the checkout, run `docker compose -f apps/crewdesk-api/docker-compose.yml down`
   and dump the old volume (`crewdesk_crewdesk-db`, after the compose project name) with a temporary
   PostgreSQL 17 container:

   ```bash
   docker run -d --rm --name crewdesk-pg17 -v crewdesk_crewdesk-db:/var/lib/postgresql/data \
     postgres:17-alpine
   docker exec crewdesk-pg17 pg_isready -U crewdesk     # repeat until it accepts connections
   docker exec crewdesk-pg17 pg_dump -U crewdesk -d crewdesk -Fc > crewdesk-pg17.dump
   docker stop crewdesk-pg17
   ```

2. Start only the new database, restore the dump, then start the API. The API must not start
   before the restore: it would create empty tables first.

   ```bash
   docker compose -f apps/crewdesk-api/docker-compose.yml up -d --wait crewdesk-db
   docker compose -f apps/crewdesk-api/docker-compose.yml exec -T crewdesk-db \
     pg_restore -U crewdesk -d crewdesk --no-owner < crewdesk-pg17.dump
   docker compose -f apps/crewdesk-api/docker-compose.yml up -d
   curl http://127.0.0.1:8787/healthz                   # "schemaVersion" matches the old server
   ```

3. When the data is checked, remove the old volume: `docker volume rm crewdesk_crewdesk-db`. Until
   then, going back is `git checkout` of the previous compose file and `docker compose up -d`.

`pg_upgrade` is another way, but the official image has only one major version's binaries, so it
needs an image with both 17 and 19. For a crewdesk database, dump and restore is simpler, and it is
the path that was tested.

## Import from the desktop app

```bash
DATABASE_URL=postgres://... bun run --cwd apps/crewdesk-api import:openbot --source /path/to/openbot.db
```

The importer opens `openbot.db` read-only and copies agents, agent tasks, channels with their members,
channel tasks and channel messages into the crewdesk store. Rows that already exist (same id) are
skipped, so it can run again. Close the desktop app first if you want a consistent snapshot. Queued
mailbox deliveries, thread history and attachments are not imported.

## Tests

```bash
bun run test:crewdesk                                    # SQLite only
TEST_DATABASE_URL=postgres://user:pass@127.0.0.1:5432/postgres bun run test:crewdesk
```

To test against the same PostgreSQL as compose and CI, start a throwaway server:

```bash
docker run -d --rm --name crewdesk-test-db -e POSTGRES_USER=crewdesk -e POSTGRES_PASSWORD=crewdesk \
  -e POSTGRES_DB=crewdesk -p 127.0.0.1:55432:5432 postgres:19.0-alpine
TEST_DATABASE_URL=postgres://crewdesk:crewdesk@127.0.0.1:55432/crewdesk bun run test:crewdesk
docker stop crewdesk-test-db
```

With `TEST_DATABASE_URL`, every suite also runs against PostgreSQL in a new database that it creates
and drops, so the user in the URL needs `CREATEDB`.

## Release and image

The `crewdesk image` workflow (`.github/workflows/crewdesk-image.yml`) runs the tests against
PostgreSQL, then builds `linux/amd64` and `linux/arm64` images and pushes them to
`ghcr.io/<owner>/crewdesk` when a release with a `crewdesk-v*` tag is published, when such a tag is
pushed, or by hand. Tag `crewdesk-v1.2.3` publishes `1.2.3`, `1.2`, `latest` and `sha-<short sha>`.
The `crewdesk-v` prefix keeps these tags apart from the desktop app's `v*.*.*` release tags.
