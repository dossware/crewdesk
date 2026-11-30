# crewdesk API (`apps/crewdesk-api`)

REST API for OpenBot agents, tasks, queues, channels and file metadata, on PostgreSQL or SQLite.
Bun, TypeScript and zod; no other runtime dependency.

Documentation: [docs/API.md](../../docs/API.md) (Docker, endpoints) and [docs/advanced.md](../../docs/advanced.md) (source, tests, upgrades). Spec: [openapi.yaml](openapi.yaml), served as `/openapi.json` and `/openapi.yaml`, with Scalar docs at `/docs`. JSON responses use snake_case.
Image: `ghcr.io/dossware/crewdesk` (built by `.github/workflows/crewdesk-image.yml`).

```bash
bun run start          # SQLite in ./data/crewdesk.db
bun run test           # add TEST_DATABASE_URL=postgres://... to also test PostgreSQL
bun run typecheck
```

| File | Holds |
| --- | --- |
| `src/server.ts` | Entry point and graceful shutdown. |
| `src/config.ts` | Environment variables. |
| `src/http.ts` | Routes, auth, validation and the error shape. No SQL. |
| `src/store.ts` | The repository: every query, shared by both databases. |
| `src/db.ts` | The PostgreSQL (`Bun.sql`) and SQLite (`bun:sqlite`) adapters. |
| `src/migrations.ts` | Schema migrations. |
| `src/schemas.ts` | Request schemas (zod). |
| `src/import-openbot.ts` | Read-only import from a desktop `openbot.db`. |

crewdesk is built on [OpenBot](../../README.md) and shares its license ([LICENSE](../../LICENSE)).
