import { AppLogo } from "@openbot/brand";
import { Button, ErrorReference, Heading, Link2, RefreshCw, Server, Text } from "@openbot/ui";
import { useText } from "@openbot/ui/text";
import { Show } from "solid-js";

const START_HOST_COMMAND = "docker compose --profile host up -d";

export function WebConnectComputer(props: {
  loading: boolean;
  failed: boolean;
  reference?: string | null;
  onJoin: () => void;
  onCreateServer?: (() => void) | undefined;
  onRefresh: () => void;
}) {
  const { t } = useText();
  return (
    <section class="conversation-panel web-connect" aria-labelledby="web-connect-title">
      <div class="web-connect-card">
        <header class="web-connect-header">
          <AppLogo variant="production" class="web-connect-logo" />
          <Heading as="h2" size="lg" id="web-connect-title">
            {props.failed ? t("webClient.notice.hostsFailed") : t("webClient.notice.connectComputer")}
          </Heading>
          <Text tone="muted">{t("webClient.connect.description")}</Text>
          <ErrorReference reference={props.failed ? props.reference : null} />
        </header>

        <Show when={props.onCreateServer}>
          {(createServer) => (
            <Button class="web-connect-hosted" onClick={() => createServer()()}>
              <Server aria-hidden="true" />
              {t("webClient.notice.createServer")}
            </Button>
          )}
        </Show>

        <ol class="web-connect-steps">
          <li>
            <span class="web-connect-step-number" aria-hidden="true">
              1
            </span>
            <div class="web-connect-step-body">
              <Text>{t("webClient.connect.stepStartHost")}</Text>
              <code class="web-connect-command">{START_HOST_COMMAND}</code>
            </div>
          </li>
          <li>
            <span class="web-connect-step-number" aria-hidden="true">
              2
            </span>
            <Text>{t("webClient.connect.stepWait")}</Text>
          </li>
          <li>
            <span class="web-connect-step-number" aria-hidden="true">
              3
            </span>
            <Text>{t("webClient.connect.stepRefresh")}</Text>
          </li>
        </ol>

        <footer class="web-connect-actions">
          <div class="web-connect-primary-actions">
            <Button
              onClick={() => props.onRefresh()}
              loading={props.loading}
              loadingLabel={t("webClient.notice.findingHosts")}
            >
              <RefreshCw aria-hidden="true" />
              {t("webClient.notice.refreshHosts")}
            </Button>
            <Button variant="outline" onClick={() => props.onJoin()}>
              <Link2 aria-hidden="true" />
              {t("webClient.notice.join")}
            </Button>
          </div>
        </footer>
      </div>
    </section>
  );
}
