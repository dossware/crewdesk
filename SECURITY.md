# Security Policy

## Supported versions

Security fixes are made on `main` and included in the next crewdesk release. No older release line
is guaranteed to receive backports.

| Version | Supported |
| --- | --- |
| `main` / latest `crewdesk-v*` release | Yes |
| Older releases | No guaranteed backports |

## Reporting a vulnerability

Do not open a public issue. Use GitHub's **Security → Report a vulnerability** flow on
[dossware/crewdesk](https://github.com/dossware/crewdesk/security) to submit a private security
advisory, or contact the dossware maintainers of the repository without publishing technical details.

Include:

- the affected version, image tag or commit;
- impact and realistic attack scenario;
- minimal reproduction steps or a proof of concept;
- whether sensitive data may already have been exposed;
- suggested remediation, if known.

Remove unrelated credentials, tokens, personal data, conversations and private files. Please allow a
reasonable remediation window before public disclosure.

A vulnerability in the upstream OpenBot code that also affects OpenBot itself should also be reported
to the [OpenBot project](https://github.com/nightly-labs/openbot/security).

## crewdesk API security model

- Set `API_TOKEN` whenever anything other than your own computer can reach the API. Without it,
  anyone who can reach the port can read and write all data. The server warns when it listens on a
  non-loopback address without a token.
- The API stores file metadata only; it never reads or serves the files themselves.
- `/healthz`, `/openapi.yaml` and `/docs` are always unauthenticated.
- Keep `DATABASE_URL`, `API_TOKEN` and `POSTGRES_PASSWORD` out of the repository; use `.env` files
  (ignored by git) or your platform's secret store.

## Desktop app security model

The desktop app is local-first but not sandboxed from the host on behalf of the user. Agents run with
`danger-full-access` and `approvalPolicy: never`; they may access local files, execute commands, use
the network, and control the embedded browser. This documented behavior alone is not a
vulnerability.

Security boundaries that should hold include:

- remote pages cannot access Node.js, the preload bridge, managed attachments, or privileged IPC;
- IPC calls are accepted only from the trusted application renderer;
- managed attachment IDs cannot escape their canonical storage roots;
- Codex and Claude credentials remain owned by their CLIs and are not copied into app storage;
- diagnostics do not expose tokens or raw sensitive stderr;
- a browser tab is scoped to its owning agent/thread in the application UI.

Reports showing a bypass of those boundaries are welcome.
