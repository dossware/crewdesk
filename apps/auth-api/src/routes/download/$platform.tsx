import { createFileRoute, redirect } from "@tanstack/solid-router";

const CREWDESK_RELEASES = "https://github.com/dossware/crewdesk/releases";

export const Route = createFileRoute("/download/$platform")({
  beforeLoad: () => {
    throw redirect({ href: CREWDESK_RELEASES, statusCode: 302 });
  },
});
