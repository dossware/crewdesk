import { createSignal } from "solid-js";
import type { McpServerTools } from "../servers/mcp-server-tools";
import type { McpServerConfig, McpTestResult } from "../servers/mcp-servers";

export function createWebMcpServerTools(options: {
  list: () => Promise<readonly McpServerConfig[]>;
  save: (config: McpServerConfig) => Promise<readonly McpServerConfig[]>;
  test: (config: McpServerConfig) => Promise<McpTestResult>;
  remove: (id: string) => Promise<readonly McpServerConfig[]>;
}) {
  const [servers, setServers] = createSignal<readonly McpServerConfig[]>([]);
  const [signIns] = createSignal<Record<string, never>>({});

  async function reload(): Promise<void> {
    setServers(await options.list());
  }

  const tools: McpServerTools = {
    servers,
    signIns,
    save: async (config) => {
      const next = await options.save(config);
      setServers(next);
      const saved = next.find((row) => (config.id ? row.id === config.id : row.name === config.name));
      if (!saved) throw new Error("That change could not be saved.");
      return saved;
    },
    test: (config) => options.test(config),
    setEnabled: async () => undefined,
    toolRuntimeNote: () => null,
    signIn: () => undefined,
    signInRequest: () => null,
    endSignInRequest: () => undefined,
  };

  async function remove(id: string): Promise<void> {
    setServers(await options.remove(id));
  }

  return { tools, reload, remove };
}
