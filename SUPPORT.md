# Support

crewdesk is maintained by dossware on a best-effort basis.

- Use the GitHub issue forms on [dossware/crewdesk](https://github.com/dossware/crewdesk/issues) for
  reproducible bugs and focused feature requests. See
  [Report a problem](docs/TROUBLESHOOTING.md#report-a-problem) for the data that a desktop bug report
  needs.
- Use the private process in [SECURITY.md](SECURITY.md) for vulnerabilities.

For the crewdesk API, first check `GET /healthz` and the server log, then
[docs/API.md](docs/API.md). Include the image tag or commit, the store (PostgreSQL version or
SQLite), the request and the `error.code` of the response.

For the desktop app, first confirm that `codex --version` or `claude --version` works in Terminal.
Run `codex login` or `claude auth login`, and restart the app after signing in. See
[Troubleshooting](docs/TROUBLESHOOTING.md) for safe reset and uninstall steps.

If you are developing from source, run:

```bash
bun run codex:doctor
bun run check
```

Share only the relevant, redacted output. Never post credentials, private files, conversation
contents, `~/.codex`, `~/.claude`, Electron `userData`, or full unreviewed stderr in public.
