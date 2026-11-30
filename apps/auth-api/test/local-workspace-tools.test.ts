import { describe, expect, it } from "vitest";
import type { AgentScope } from "../src/server/local-workspace-access";
import {
  ASK_AGENT_MAX_DEPTH,
  agentsForReply,
  buildAgentSystemPrompt,
  dispatchWorkspaceTool,
  mentionedAgentIds,
  nextRoundRobin,
  type PublicAgent,
  type PublicFile,
  type PublicGroup,
  type PublicSchedule,
  type PublicTask,
  type RosterAgent,
  shortAgentDescription,
  type WorkspaceToolContext,
} from "../src/server/local-workspace-tools";

function agent(id: string, name: string, scope: AgentScope = "personal"): PublicAgent {
  return { id, name, avatar: "aura.blue.knight", instructions: "", title: "", scope, createdAt: 1, updatedAt: 1 };
}

function memoryContext(options?: { isAdmin?: boolean; askDepth?: number }): WorkspaceToolContext & {
  store: {
    agents: PublicAgent[];
    groups: PublicGroup[];
    tasks: PublicTask[];
    files: PublicFile[];
    schedules: PublicSchedule[];
    memories: { id: string; content: string }[];
    searches: string[];
    fetches: string[];
  };
} {
  const groups: PublicGroup[] = [];
  const tasks: PublicTask[] = [];
  const files: PublicFile[] = [];
  const schedules: PublicSchedule[] = [];
  const memories: { id: string; content: string }[] = [];
  const searches: string[] = [];
  const fetches: string[] = [];
  const store = {
    agents: [agent("a1", "Ash"), agent("a2", "Nyx"), agent("a3", "Helix", "shared")],
    groups,
    tasks,
    files,
    schedules,
    memories,
    searches,
    fetches,
  };
  const ctx: WorkspaceToolContext & { store: typeof store } = {
    store,
    isAdmin: options?.isAdmin ?? true,
    userId: "user-1",
    conversationId: "convo-1",
    currentAgentId: "a1",
    async createAgent(input) {
      const created = agent(`agent-${store.agents.length + 1}`, input.name, input.scope);
      created.avatar = input.avatar;
      created.instructions = input.instructions;
      store.agents.push(created);
      return created;
    },
    async createGroup(input) {
      const created: PublicGroup = {
        id: `group-${store.groups.length + 1}`,
        name: input.name,
        agentIds: input.agentIds,
        createdAt: 1,
        updatedAt: 1,
      };
      store.groups.push(created);
      return created;
    },
    async addToGroup(input) {
      const group = store.groups.find((item) => item.id === input.groupId);
      if (!group) throw new Error("The group was not found.");
      group.agentIds = [...new Set([...group.agentIds, ...input.agentIds])];
      return group;
    },
    async startTask(input) {
      const task: PublicTask = {
        id: `task-${store.tasks.length + 1}`,
        title: input.title,
        prompt: input.prompt,
        status: "queued",
        step: 0,
        stepCap: 8,
        log: "",
        result: null,
        conversationId: input.conversationId ?? null,
        agentId: input.agentId,
        createdAt: 1,
        updatedAt: 1,
      };
      store.tasks.push(task);
      return task;
    },
    async saveFile(input) {
      const file: PublicFile = {
        id: `file-${store.files.length + 1}`,
        name: input.name,
        folder: input.folder,
        scope: input.scope,
        mime: "text/plain",
        size: input.content.length,
        createdAt: 1,
        updatedAt: 1,
      };
      store.files.push(file);
      return file;
    },
    async readFile(input) {
      const file = store.files.find((item) => item.id === input.fileId || item.name === input.name);
      if (!file) throw new Error("The file was not found.");
      return { name: file.name, content: "hello from library" };
    },
    async listFiles(input) {
      return store.files.filter(
        (file) => (!input.folder || file.folder === input.folder) && (!input.scope || file.scope === input.scope),
      );
    },
    async createSchedule(input) {
      const schedule: PublicSchedule = {
        id: `sched-${store.schedules.length + 1}`,
        name: input.name,
        prompt: input.prompt,
        hour: input.hour,
        minute: input.minute,
        timezone: input.timezone ?? "Asia/Bangkok",
        paused: false,
        agentId: input.agentId ?? null,
        groupId: input.groupId ?? null,
        lastRunAt: null,
        nextRunAt: 2,
        createdAt: 1,
        updatedAt: 1,
      };
      store.schedules.push(schedule);
      return schedule;
    },
    askDepth: options?.askDepth ?? 0,
    async listAgents() {
      return store.agents.map((item) => ({
        id: item.id,
        name: item.name,
        scope: item.scope,
        instructions: item.instructions,
      }));
    },
    async askAgent(agent, message) {
      return `${agent} heard: ${message}`;
    },
    async webSearch(query) {
      store.searches.push(query);
      return `1. Result for ${query}\nhttps://example.com`;
    },
    async fetchUrl(url) {
      store.fetches.push(url);
      return `Fetched ${url}`;
    },
    async remember(content) {
      const saved = { id: `mem-${store.memories.length + 1}`, content };
      store.memories.push(saved);
      return saved;
    },
    async recall(query) {
      return store.memories.filter((item) => item.content.toLowerCase().includes(query.toLowerCase()));
    },
    async callMcpTool(name) {
      return `mcp-result:${name}`;
    },
  };
  return ctx;
}

describe("mention routing", () => {
  const members = [
    { id: "a1", name: "Ash" },
    { id: "a2", name: "Nyx" },
    { id: "a3", name: "Ashka" },
  ];

  it("selects @Name mentions, preferring the longest name", () => {
    expect(mentionedAgentIds("Hello @Ashka and @Nyx", members)).toEqual(["a3", "a2"]);
    expect(mentionedAgentIds("Hi @Ash", members)).toEqual(["a1"]);
  });

  it("uses round-robin when nobody is mentioned", () => {
    expect(nextRoundRobin(["a1", "a2", "a3"], null)).toBe("a1");
    expect(nextRoundRobin(["a1", "a2", "a3"], "a1")).toBe("a2");
    expect(nextRoundRobin(["a1", "a2", "a3"], "a3")).toBe("a1");
    expect(agentsForReply("hello all", members, "a2")).toEqual(["a3"]);
    expect(agentsForReply("ask @Nyx", members, "a1")).toEqual(["a2"]);
  });
});

describe("tool dispatch", () => {
  it("creates an agent, a mixed group, and a task", async () => {
    const ctx = memoryContext({ isAdmin: true });
    const created = await dispatchWorkspaceTool(
      {
        id: "1",
        name: "create_agent",
        input: { name: "Bolt", look: "blaze.gold.mage", instructions: "Be brief", scope: "shared" },
      },
      ctx,
    );
    expect(created.agents[0]?.scope).toBe("shared");
    expect(created.agents[0]?.avatar).toBe("blaze.gold.mage");
    const group = await dispatchWorkspaceTool(
      { id: "2", name: "create_group", input: { name: "Crew", agent_ids: ["a1", "a3"] } },
      ctx,
    );
    expect(group.groups[0]?.agentIds).toEqual(["a1", "a3"]);
    await dispatchWorkspaceTool(
      { id: "3", name: "add_to_group", input: { group_id: group.groups[0]?.id, agent_ids: ["a2"] } },
      ctx,
    );
    expect(ctx.store.groups[0]?.agentIds).toEqual(["a1", "a3", "a2"]);
    const task = await dispatchWorkspaceTool({ id: "4", name: "start_task", input: { prompt: "Write a plan" } }, ctx);
    expect(task.tasks[0]?.status).toBe("queued");
    expect(task.tasks[0]?.agentId).toBe("a1");
  });

  it("rejects a shared agent for a non-admin and an invalid look", async () => {
    const ctx = memoryContext({ isAdmin: false });
    const shared = await dispatchWorkspaceTool(
      { id: "1", name: "create_agent", input: { name: "Bolt", scope: "shared" } },
      ctx,
    );
    expect(shared.agents).toHaveLength(0);
    expect(shared.text).toMatch(/admin/i);
    const look = await dispatchWorkspaceTool(
      { id: "2", name: "create_agent", input: { name: "Bolt", look: "not-a-look" } },
      ctx,
    );
    expect(look.text).toMatch(/look/i);
  });

  it("saves, lists, and reads library files and creates a schedule", async () => {
    const ctx = memoryContext({ isAdmin: true });
    const saved = await dispatchWorkspaceTool(
      { id: "1", name: "save_file", input: { name: "notes.md", content: "hello", folder: "briefs", scope: "shared" } },
      ctx,
    );
    expect(saved.files[0]?.scope).toBe("shared");
    const listed = await dispatchWorkspaceTool({ id: "2", name: "list_files", input: { scope: "shared" } }, ctx);
    expect(listed.text).toContain("notes.md");
    const read = await dispatchWorkspaceTool({ id: "3", name: "read_file", input: { name: "notes.md" } }, ctx);
    expect(read.text).toContain("hello from library");
    const schedule = await dispatchWorkspaceTool(
      { id: "4", name: "create_schedule", input: { prompt: "Daily recap", hour: 8, minute: 0 } },
      ctx,
    );
    expect(schedule.schedules[0]?.hour).toBe(8);
    expect(schedule.schedules[0]?.timezone).toBe("Asia/Bangkok");
    expect(schedule.text).toContain("08:00");
  });

  it("dispatches MCP tools and reports unknown tools", async () => {
    const ctx = memoryContext();
    const mcp = await dispatchWorkspaceTool({ id: "1", name: "mcp_abcd1234_search", input: { q: "hi" } }, ctx);
    expect(mcp.text).toBe("mcp-result:mcp_abcd1234_search");
    const unknown = await dispatchWorkspaceTool({ id: "2", name: "explode", input: {} }, ctx);
    expect(unknown.text).toMatch(/unknown tool/i);
  });
});

describe("agent roster and consultation", () => {
  it("builds a system prompt that names the agent and lists the others", () => {
    const ash: RosterAgent = {
      id: "a1",
      name: "Ash",
      scope: "personal",
      instructions: "You help with writing.",
    };
    const yo: RosterAgent = {
      id: "a-yo",
      name: "Yo",
      scope: "personal",
      instructions: "You are Yo, a researcher who tracks music news.",
    };
    const prompt = buildAgentSystemPrompt(ash, [yo]);
    expect(prompt).toContain("Your name is Ash.");
    expect(prompt).toContain("You help with writing.");
    expect(prompt).toContain("Yo (personal): You are Yo, a researcher who tracks music news.");
    expect(prompt).toContain("list_agents");
    expect(prompt).toContain("ask_agent");
    expect(shortAgentDescription("x".repeat(200)).endsWith("…")).toBe(true);
  });

  it("lists agents and consults another agent, stopping at the depth limit", async () => {
    const ctx = memoryContext({ isAdmin: true });
    const ash = ctx.store.agents.find((item) => item.name === "Ash");
    if (ash) ash.instructions = "You help with writing.";
    const yo = agent("a-yo", "Yo");
    yo.instructions = "You are Yo, a researcher who tracks music news.";
    ctx.store.agents.push(yo);
    const listed = await dispatchWorkspaceTool({ id: "1", name: "list_agents", input: {} }, ctx);
    expect(listed.text).toContain("Ash (you)");
    expect(listed.text).toContain("Yo (personal)");
    const asked = await dispatchWorkspaceTool(
      { id: "2", name: "ask_agent", input: { agent: "Yo", message: "รู้จักกันไหม" } },
      ctx,
    );
    expect(asked.text).toContain("Yo replied");
    expect(asked.text).toContain("รู้จักกันไหม");
    const limited = memoryContext({ askDepth: ASK_AGENT_MAX_DEPTH });
    limited.store.agents.push(yo);
    const blocked = await dispatchWorkspaceTool(
      { id: "3", name: "ask_agent", input: { agent: "Yo", message: "hello" } },
      limited,
    );
    expect(blocked.text).toMatch(/depth limit/i);
    const missing = await dispatchWorkspaceTool(
      { id: "4", name: "ask_agent", input: { agent: "Unknown", message: "hello" } },
      ctx,
    );
    expect(missing.text).toMatch(/not found/i);
  });
});

describe("search, fetch and memory tools", () => {
  it("searches the web, fetches a URL, and remembers facts", async () => {
    const ctx = memoryContext();
    const search = await dispatchWorkspaceTool(
      { id: "s1", name: "web_search", input: { query: "openbot workspace" } },
      ctx,
    );
    expect(search.text).toContain("https://example.com");
    expect(ctx.store.searches).toEqual(["openbot workspace"]);
    const fetched = await dispatchWorkspaceTool(
      { id: "s2", name: "fetch_url", input: { url: "https://example.com/docs" } },
      ctx,
    );
    expect(fetched.text).toContain("https://example.com/docs");
    const remembered = await dispatchWorkspaceTool(
      { id: "s3", name: "remember", input: { content: "The user's favorite color is gold." } },
      ctx,
    );
    expect(remembered.text).toContain("favorite color is gold");
    const recalled = await dispatchWorkspaceTool({ id: "s4", name: "recall", input: { query: "color" } }, ctx);
    expect(recalled.text).toContain("favorite color is gold");
  });

  it("injects saved memories into the system prompt", () => {
    const ash: RosterAgent = { id: "a1", name: "Ash", scope: "personal", instructions: "Be helpful." };
    const prompt = buildAgentSystemPrompt(ash, [], ["The user's favorite color is gold."]);
    expect(prompt).toContain("Memories you have saved:");
    expect(prompt).toContain("The user's favorite color is gold.");
    expect(prompt).toContain("web_search");
  });
});
