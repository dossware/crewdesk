// crewdesk self-hosting: builds the account service for a Docker container that runs it with
// workerd (`wrangler dev --local`) instead of on Cloudflare. Set CREWDESK_SELF_HOSTED=true for
// `vite build`. The build then drops the openbot.run routes, the Cloudflare-only service bindings
// (email relay, media gateway, send_email) and every upstream default in `vars`. The container sets
// the real values at start (see docker/crewdesk-web/entrypoint.sh).

export function isSelfHostedBuild(environment: NodeJS.ProcessEnv): boolean {
  return environment.CREWDESK_SELF_HOSTED === "true";
}

/** Upstream production values in wrangler.jsonc `vars` that must not reach a self-hosted build. */
export const SELF_HOSTED_VARS: Readonly<Record<string, string>> = {
  AUTH_EXPOSE_DEVELOPMENT_CODE: "false",
  BROWSER_EXTENSION_IDS: "",
  EMAIL_SMTP_HOST: "",
  EMAIL_SMTP_PORT: "",
  EMAIL_SMTP_USERNAME: "",
  EMAIL_SMTP_OVERFLOW_USERNAME: "",
  EMAIL_SMTP_OVERFLOW_2_USERNAME: "",
  EMAIL_SMTP_OVERFLOW_3_USERNAME: "",
  EMAIL_FROM: "",
  EMAIL_REPLY_TO: "",
  EMAIL_LICENSE_REPLY_TO: "",
  EMAIL_LICENSE_FROM: "",
  REMOTE_TICKET_KEY_ID: "crewdesk-1",
  REMOTE_SIGNAL_URL: "",
  REMOTE_SIGNAL_HOMES: "",
  REMOTE_SIGNAL_HOME_LOCATIONS: "",
  REMOTE_SIGNAL_HOME_COUNTRIES: "",
  REMOTE_AUTH_WEBHOOK_URL: "",
  REMOTE_AUTH_WEBHOOK_URLS: "",
  SIGNAL_ENTRY_ZONE_ID: "",
  HOSTED_SERVERS_ENABLED: "false",
  HOSTED_SERVERS_ALLOWED_USER_IDS: "",
  LICENSE_TRIAL_END: "",
  BILLING_COUNTRY_REQUIRED: "false",
  GITHUB_APP_CLIENT_ID: "",
  FEEDBACK_WITHDRAWN_REPOSITORY: "",
  CF_ACCESS_TEAM_DOMAIN: "",
  CF_ACCESS_ADMIN_AUD: "",
  APNS_TEAM_ID: "",
  APNS_TOPIC: "",
};

interface SelfHostedWorkerConfig {
  routes?: readonly unknown[];
  services?: readonly unknown[];
  send_email?: readonly unknown[];
  secrets?: unknown;
}

/**
 * Removes what only Cloudflare's network (or OpenBot's account there) can serve. Also drops the
 * declared secret list: with it, wrangler passes only those names from .dev.vars to the Worker, and
 * a self-hosted service sets more (PUBLIC_URL, SERVER_CLAIMS_ADMIN_TOKEN, ...).
 */
export function stripCloudflareOnlyBindings(config: SelfHostedWorkerConfig): void {
  config.routes = [];
  config.services = [];
  config.send_email = [];
  config.secrets = undefined;
}
