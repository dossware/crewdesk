import { Button, ConfirmDialog, SettingsSection, Text } from "@openbot/ui";
import { useText } from "@openbot/ui/text";
import { createSignal, For, Show } from "solid-js";
import { McpServerControls } from "./McpServerControls";
import { McpServerForm } from "./McpServerForm";
import type { McpServerTools } from "./mcp-server-tools";
import type { McpServerConfig } from "./mcp-servers";
import "./server-mcp.css";

export interface ServerMcpPanelProps {
  tools: McpServerTools;
  onRemove: (id: string) => Promise<void>;
  httpOnly?: boolean;
}

export function ServerMcpPanel(props: ServerMcpPanelProps) {
  const { t, errorMessage } = useText();
  const [editing, setEditing] = createSignal<string | "new" | null>(null);
  const [pendingRemove, setPendingRemove] = createSignal<McpServerConfig | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");

  function closeForm(saved: McpServerConfig | null): void {
    setEditing(null);
    if (saved) setError("");
  }

  async function confirmRemove(): Promise<void> {
    const target = pendingRemove();
    if (!target) return;
    setBusy(true);
    try {
      await props.onRemove(target.id);
      setPendingRemove(null);
      setError("");
    } catch (cause) {
      setError(errorMessage(cause, t("mcp.panel.saveFailed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Show
      when={editing() === null}
      fallback={
        <McpServerForm
          tools={props.tools}
          id={editing() === "new" ? null : editing()}
          httpOnly={props.httpOnly === true}
          onClose={closeForm}
        />
      }
    >
      <SettingsSection
        class="server-mcp-section"
        title={t("server.settings.mcpTitle")}
        description={t("server.settings.mcpDescription")}
        actions={
          <Button type="button" size="sm" onClick={() => setEditing("new")}>
            {t("server.settings.mcpAdd")}
          </Button>
        }
      >
        <Show when={error()}>
          <Text variant="caption" tone="danger">
            {error()}
          </Text>
        </Show>
        <Show
          when={props.tools.servers().length > 0}
          fallback={
            <Text variant="body" tone="muted">
              {t("server.settings.mcpEmpty")}
            </Text>
          }
        >
          <ul class="server-mcp-list">
            <For each={props.tools.servers()}>
              {(server) => (
                <li class="server-mcp-list-item">
                  <div class="server-mcp-list-copy">
                    <Text variant="body">{server.name}</Text>
                    <Text variant="caption" tone="muted">
                      {server.url}
                    </Text>
                  </div>
                  <div class="server-mcp-list-actions">
                    <McpServerControls tools={props.tools} id={server.id} />
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(server.id)}>
                      {t("mcp.panel.editTitle")}
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setPendingRemove(server)}>
                      {t("marketplace.app.remove.action")}
                    </Button>
                  </div>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </SettingsSection>
      <ConfirmDialog
        open={pendingRemove() !== null}
        onCancel={() => setPendingRemove(null)}
        onConfirm={() => void confirmRemove()}
        title={t("marketplace.app.remove.confirmTitle", { name: pendingRemove()?.name ?? "" })}
        description={t("marketplace.app.remove.description")}
        tone="destructive"
        confirmLabel={t("marketplace.app.remove.action")}
        pending={busy()}
        initialFocus="cancel"
      />
    </Show>
  );
}
