import { DEFAULT_FLAME_LOOK_ID, storedFlameLook } from "@openbot/contracts/flame-avatar";
import { type DynamicRecord, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { type AgentScope, canCreateScope, isAgentScope, requestedScope } from "./local-workspace-access";

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: DynamicRecord;
}

export interface ToolCall {
  id: string;
  name: string;
  input: DynamicRecord;
  /** Gemini 3 function calls must echo their thought signature on the next turn. */
  thoughtSignature?: string;
}

export interface PublicAgent {
  id: string;
  name: string;
  avatar: string;
  avatarUrl?: string | null;
  instructions: string;
  title: string;
  scope: AgentScope;
  /** Per-agent AI provider/model; null = follow the account default. */
  provider?: string | null;
  model?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PublicGroup {
  id: string;
  name: string;
  agentIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface PublicTask {
  id: string;
  title: string;
  prompt: string;
  status: string;
  step: number;
  stepCap: number;
  log: string;
  result: string | null;
  conversationId: string | null;
  agentId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PublicFile {
  id: string;
  name: string;
  folder: string;
  scope: AgentScope;
  mime: string;
  size: number;
  createdAt: number;
  updatedAt: number;
}

export interface PublicSchedule {
  id: string;
  name: string;
  prompt: string;
  hour: number;
  minute: number;
  timezone: string;
  paused: boolean;
  agentId: string | null;
  groupId: string | null;
  lastRunAt: number | null;
  nextRunAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface ToolEffects {
  text: string;
  agents: PublicAgent[];
  groups: PublicGroup[];
  tasks: PublicTask[];
  files: PublicFile[];
  schedules: PublicSchedule[];
}

export interface WorkspaceToolContext {
  isAdmin: boolean;
  userId: string;
  conversationId?: string;
  currentAgentId?: string;
  createAgent(input: { name: string; avatar: string; instructions: string; scope: AgentScope }): Promise<PublicAgent>;
  createGroup(input: { name: string; agentIds: string[] }): Promise<PublicGroup>;
  addToGroup(input: { groupId: string; agentIds: string[] }): Promise<PublicGroup>;
  startTask(input: { title: string; prompt: string; agentId: string; conversationId?: string }): Promise<PublicTask>;
  saveFile(input: { name: string; content: string; folder: string; scope: AgentScope }): Promise<PublicFile>;
  readFile(input: { fileId?: string; name?: string }): Promise<{ name: string; content: string }>;
  listFiles(input: { folder?: string; scope?: AgentScope }): Promise<PublicFile[]>;
  createSchedule(input: {
    name: string;
    prompt: string;
    hour: number;
    minute: number;
    timezone?: string;
    agentId?: string;
    groupId?: string;
  }): Promise<PublicSchedule>;
  askDepth?: number;
  listAgents(): Promise<RosterAgent[]>;
  askAgent(agent: string, message: string): Promise<string>;
  webSearch?(query: string): Promise<string>;
  fetchUrl?(url: string): Promise<string>;
  remember?(content: string): Promise<{ id: string; content: string }>;
  recall?(query: string): Promise<{ id: string; content: string }[]>;
  callMcpTool?(name: string, input: DynamicRecord): Promise<string>;
  addMcpConnector?(input: { url: string; name?: string }): Promise<string>;
  generateImage?(input: {
    prompt: string;
    name?: string;
  }): Promise<PublicFile & { downloadPath: string; model: string }>;
  browserAction?(input: BrowserToolInput): Promise<{ text: string; file?: StoredMediaFile }>;
  generateSpeech?(input: { text: string; voice?: string; name?: string }): Promise<StoredMediaFile>;
  renderReport?(input: { title: string; body: string; name?: string }): Promise<StoredMediaFile>;
  generateVideo?(input: {
    prompt: string;
    durationSeconds: number;
    aspectRatio: "16:9" | "9:16";
    name?: string;
  }): Promise<StoredMediaFile>;
}

/** A file saved to the Library by a generator, with the path the chat uses to show it. */
export type StoredMediaFile = PublicFile & { downloadPath: string; model: string };

export type BrowserToolAction = "open" | "read" | "click" | "type" | "press" | "screenshot";

export interface BrowserToolInput {
  action: BrowserToolAction;
  url?: string;
  target?: string;
  text?: string;
  submit?: boolean;
  key?: string;
  name?: string;
}

export const ASK_AGENT_MAX_DEPTH = 2;

export interface RosterAgent {
  id: string;
  name: string;
  scope: AgentScope;
  instructions: string;
}

export function shortAgentDescription(instructions: string, max = 160): string {
  const line = instructions.trim().replace(/\s+/gu, " ");
  if (!line) return "No description yet.";
  if (line.length <= max) return line;
  return `${line.slice(0, max - 1).trimEnd()}…`;
}

// วันนี้ตามเวลาไทย (YYYY-MM-DD) — ให้ agent รู้วันที่จริง ไม่งั้นข่าว/ข้อมูลล่าสุดจะดึงของปีเก่าจากความจำของโมเดล
export function currentDateLine(now: Date = new Date()): string {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return `${day} (Asia/Bangkok)`;
}

export function buildAgentSystemPrompt(
  agent: RosterAgent,
  others: readonly RosterAgent[],
  memories: readonly string[] = [],
  now: Date = new Date(),
): string {
  const own = agent.instructions.trim() || `You are ${agent.name}.`;
  const lines = others.map((item) => `- ${item.name} (${item.scope}): ${shortAgentDescription(item.instructions)}`);
  const roster =
    lines.length > 0
      ? `Other agents on this workspace:\n${lines.join("\n")}`
      : "There are no other agents on this workspace yet.";
  const memoryBlock =
    memories.length > 0 ? `Memories you have saved:\n${memories.map((item) => `- ${item}`).join("\n")}` : "";
  return [
    `Your name is ${agent.name}. You are a ${agent.scope} agent.`,
    own,
    roster,
    "Teammates can talk. When a task needs another specialty, call ask_agent with their name and a clear question, then relay their answer. In a group, prefer consulting the right teammate instead of guessing. Use list_agents if you need ids or names.",
    `Today is ${currentDateLine(now)}. This is the real current date, so trust it over anything you remember.`,
    "Use web_search and fetch_url when you need current information from the public web. For news, prices, schedules or anything time-sensitive, put today's date or the current year in the search query and only report items from the last few days. If the results are older, say so plainly instead of presenting them as today's news.",
    "For sites that need clicking, forms, or JavaScript, use the browser tools: browser_open, browser_read, browser_click, browser_type, browser_press, and browser_screenshot. Never submit a payment, purchase, or sign-in without the user's explicit confirmation. When browser_screenshot returns an image, include its markdown exactly so the user sees it.",
    "When the user wants to connect an MCP server, ask for its https URL if they have not given one, then call add_mcp_connector with it. If the result contains a sign-in link, send that link to the user exactly as written and tell them to come back and ask again after signing in.",
    "Use remember to store lasting facts, and recall to look up saved memories.",
    "When the user asks to draw, generate, create, or make an image/picture/logo, you MUST call the generate_image tool. Do not say you lack image tools.",
    "When the user asks for a voice, narration, or spoken audio, call generate_speech. For a video or clip, call generate_video. Paste the markdown the tool returns so the file plays in chat.",
    "When the user asks for a PDF, report, or printable document, call create_pdf with the title and the full body text (# for headings, - for bullets). Give the user the download link it returns.",
    memoryBlock,
  ]
    .filter((block) => block.length > 0)
    .join("\n\n");
}

export function resolveRosterAgent(query: string, agents: readonly RosterAgent[]): RosterAgent | null {
  const raw = query.trim();
  const needle = raw.toLowerCase();
  if (!needle) return null;
  const exact =
    agents.find((item) => item.id === raw) ?? agents.find((item) => item.name.toLowerCase() === needle) ?? null;
  if (exact) return exact;
  const partial = agents.filter(
    (item) => item.name.toLowerCase().startsWith(needle) || item.name.toLowerCase().includes(needle),
  );
  return partial.length === 1 ? (partial[0] ?? null) : null;
}

export const DEFAULT_AVATAR = DEFAULT_FLAME_LOOK_ID;

export function isAvatarLook(value: unknown): value is string {
  return storedFlameLook(value) !== null;
}

function objectSchema(properties: DynamicRecord, required: string[]): DynamicRecord {
  return { type: "object", properties, required, additionalProperties: false };
}

export const WORKSPACE_TOOLS: ToolDefinition[] = [
  {
    name: "create_agent",
    description:
      "Create an agent with a name, optional look (style.color.shape), instructions, and scope. Shared scope is only allowed for admins.",
    parameters: objectSchema(
      {
        name: { type: "string" },
        look: { type: "string", description: "style.color.shape such as aura.blue.knight" },
        instructions: { type: "string" },
        scope: { type: "string", enum: ["personal", "shared"] },
      },
      ["name"],
    ),
  },
  {
    name: "create_group",
    description:
      "Create a group chat room with two or more agents. Pass agent ids from list_agents, or agent names. Personal and shared agents can be mixed.",
    parameters: objectSchema(
      {
        name: { type: "string" },
        agent_ids: {
          type: "array",
          items: { type: "string" },
          description: "Agent ids or exact agent names from list_agents",
        },
      },
      ["name", "agent_ids"],
    ),
  },
  {
    name: "add_to_group",
    description: "Add one or more agents to an existing group.",
    parameters: objectSchema(
      {
        group_id: { type: "string" },
        agent_ids: {
          type: "array",
          items: { type: "string" },
          description: "Agent ids or exact agent names from list_agents",
        },
      },
      ["group_id", "agent_ids"],
    ),
  },
  {
    name: "start_task",
    description: "Start a background task that keeps running on the server after the browser closes.",
    parameters: objectSchema(
      {
        prompt: { type: "string" },
        title: { type: "string" },
        agent_id: { type: "string" },
      },
      ["prompt"],
    ),
  },
  {
    name: "save_file",
    description: "Save a text file to the Library. Shared files can be created only by admins.",
    parameters: objectSchema(
      {
        name: { type: "string" },
        content: { type: "string" },
        folder: { type: "string" },
        scope: { type: "string", enum: ["personal", "shared"] },
      },
      ["name", "content"],
    ),
  },
  {
    name: "read_file",
    description: "Read a Library file by id or name.",
    parameters: objectSchema(
      {
        file_id: { type: "string" },
        name: { type: "string" },
      },
      [],
    ),
  },
  {
    name: "list_files",
    description: "List Library files visible to the current user.",
    parameters: objectSchema(
      {
        folder: { type: "string" },
        scope: { type: "string", enum: ["personal", "shared"] },
      },
      [],
    ),
  },
  {
    name: "create_schedule",
    description:
      "Create a daily schedule (default timezone Asia/Bangkok) that starts a background task for an agent or group.",
    parameters: objectSchema(
      {
        prompt: { type: "string" },
        hour: { type: "integer", minimum: 0, maximum: 23 },
        minute: { type: "integer", minimum: 0, maximum: 59 },
        timezone: { type: "string" },
        name: { type: "string" },
        agent_id: { type: "string" },
        group_id: { type: "string" },
      },
      ["prompt", "hour"],
    ),
  },
  {
    name: "list_agents",
    description:
      "List the agents visible on this workspace, including each id, name, scope, and a short description. Use the id values with create_group and add_to_group.",
    parameters: objectSchema({}, []),
  },
  {
    name: "ask_agent",
    description: "Consult another agent by name or id and return its reply. Use this when you need their expertise.",
    parameters: objectSchema(
      {
        agent: { type: "string", description: "The other agent's name or id" },
        message: { type: "string" },
      },
      ["agent", "message"],
    ),
  },
  {
    name: "web_search",
    description:
      "Search the public web using the configured search provider (Brave, Tavily or SearXNG). For time-sensitive topics, include today's date or the current year in the query.",
    parameters: objectSchema({ query: { type: "string" } }, ["query"]),
  },
  {
    name: "fetch_url",
    description: "Fetch a public http or https page and return its text. Private and local addresses are blocked.",
    parameters: objectSchema({ url: { type: "string" } }, ["url"]),
  },
  {
    name: "add_mcp_connector",
    description:
      "Connect a remote MCP server by its https URL. Checks the link. If the server needs sign-in, returns a sign-in link to send the user; once they finish, the connector is saved and bound to this agent.",
    parameters: objectSchema({ url: { type: "string" }, name: { type: "string" } }, ["url"]),
  },
  {
    name: "remember",
    description: "Save a lasting fact to this agent's long-term memory.",
    parameters: objectSchema({ content: { type: "string" } }, ["content"]),
  },
  {
    name: "recall",
    description: "Look up this agent's saved memories that match a query.",
    parameters: objectSchema({ query: { type: "string" } }, ["query"]),
  },
  {
    name: "generate_image",
    description:
      "Generate an image with Vertex AI (Gemini) from a text prompt and save it to the Library. Use this when the user asks to draw, generate, or create a picture.",
    parameters: objectSchema(
      {
        prompt: { type: "string", description: "What to draw" },
        name: { type: "string", description: "Optional file name, e.g. sunset.png" },
      },
      ["prompt"],
    ),
  },
  {
    name: "generate_speech",
    description:
      "Turn text into spoken audio (Gemini text-to-speech on Vertex AI), save it to the Library as a WAV, and play it in chat. Use it when the user asks for a voice, narration, or audio read-out.",
    parameters: objectSchema(
      {
        text: { type: "string", description: "What to say. Keep the language the user wrote in." },
        voice: {
          type: "string",
          description: "Optional prebuilt voice, e.g. Kore, Puck, Charon, Zephyr, Aoede. Default Kore.",
        },
        name: { type: "string", description: "Optional file name, e.g. welcome.wav" },
      },
      ["text"],
    ),
  },
  {
    name: "create_pdf",
    description:
      "Write a PDF document (A4) from text and save it to the shared Library under Reports. Use it when the user asks for a PDF, report, or printable file. Thai and English both render.",
    parameters: objectSchema(
      {
        title: { type: "string", description: "Document title shown at the top." },
        body: {
          type: "string",
          description:
            "Full document text. Blank lines separate paragraphs; start a line with # for a heading and - for a bullet.",
        },
        name: { type: "string", description: "Optional file name, e.g. weekly-report.pdf" },
      },
      ["title", "body"],
    ),
  },
  {
    name: "generate_video",
    description:
      "Generate a short video with sound (Veo on Vertex AI), save it to the Library as an MP4, and play it in chat. It takes one to three minutes; tell the user it is rendering before you call it.",
    parameters: objectSchema(
      {
        prompt: { type: "string", description: "Describe the scene, action, camera, and sound." },
        duration_seconds: {
          type: "integer",
          minimum: 4,
          maximum: 8,
          description: "Clip length in seconds: 4, 6, or 8. Default 8.",
        },
        aspect_ratio: { type: "string", enum: ["16:9", "9:16"], description: "16:9 landscape or 9:16 vertical." },
        name: { type: "string", description: "Optional file name, e.g. intro.mp4" },
      },
      ["prompt"],
    ),
  },
  {
    name: "browser_open",
    description:
      "Open a web page in this agent's browser (headless Chromium on the server) and return its title and text. Use it for sites that need clicking, forms, or JavaScript.",
    parameters: objectSchema({ url: { type: "string", description: "https:// address to open" } }, ["url"]),
  },
  {
    name: "browser_read",
    description: "Return the title and text of the page the browser is on now.",
    parameters: objectSchema({}, []),
  },
  {
    name: "browser_click",
    description:
      "Click a button, link, or element. Pass its visible text or label, or css=<selector> for a CSS selector.",
    parameters: objectSchema({ target: { type: "string" } }, ["target"]),
  },
  {
    name: "browser_type",
    description:
      "Type text into a field found by its label, placeholder, or css=<selector>. Set submit to press Enter afterwards.",
    parameters: objectSchema(
      {
        target: { type: "string" },
        text: { type: "string" },
        submit: { type: "boolean" },
      },
      ["target", "text"],
    ),
  },
  {
    name: "browser_press",
    description: "Press a key on the current page, such as Enter, Tab, or Escape.",
    parameters: objectSchema({ key: { type: "string" } }, ["key"]),
  },
  {
    name: "browser_screenshot",
    description:
      "Take a screenshot of the page the browser is on, save it to the Library, and show it in chat. Include the returned markdown in your reply.",
    parameters: objectSchema({ name: { type: "string", description: "Optional file name, e.g. shop.png" } }, []),
  },
];

export function emptyEffects(text: string): ToolEffects {
  return { text, agents: [], groups: [], tasks: [], files: [], schedules: [] };
}

export function mergeEffects(base: ToolEffects, next: ToolEffects): ToolEffects {
  return {
    text: next.text,
    agents: [...base.agents, ...next.agents],
    groups: [...base.groups, ...next.groups],
    tasks: [...base.tasks, ...next.tasks],
    files: [...base.files, ...next.files],
    schedules: [...base.schedules, ...next.schedules],
  };
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const items: string[] = [];
  for (const entry of value) {
    if (!isString(entry) || !entry.trim()) return null;
    items.push(entry.trim());
  }
  return items;
}

function trimText(value: unknown, max: number): string | null {
  if (!isString(value)) return null;
  const text = value.trim();
  if (!text || text.length > max) return null;
  return text;
}

export async function dispatchWorkspaceTool(call: ToolCall, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  try {
    if (call.name.startsWith("mcp_")) {
      if (!ctx.callMcpTool) return emptyEffects("That MCP tool is not available.");
      const result = await ctx.callMcpTool(call.name, call.input);
      return emptyEffects(result);
    }
    if (call.name === "create_agent") return await toolCreateAgent(call.input, ctx);
    if (call.name === "create_group") return await toolCreateGroup(call.input, ctx);
    if (call.name === "add_to_group") return await toolAddToGroup(call.input, ctx);
    if (call.name === "start_task") return await toolStartTask(call.input, ctx);
    if (call.name === "save_file") return await toolSaveFile(call.input, ctx);
    if (call.name === "read_file") return await toolReadFile(call.input, ctx);
    if (call.name === "list_files") return await toolListFiles(call.input, ctx);
    if (call.name === "create_schedule") return await toolCreateSchedule(call.input, ctx);
    if (call.name === "list_agents") return await toolListAgents(ctx);
    if (call.name === "ask_agent") return await toolAskAgent(call.input, ctx);
    if (call.name === "web_search") return await toolWebSearch(call.input, ctx);
    if (call.name === "fetch_url") return await toolFetchUrl(call.input, ctx);
    if (call.name === "generate_speech") return await toolGenerateSpeech(call.input, ctx);
    if (call.name === "generate_video") return await toolGenerateVideo(call.input, ctx);
    if (call.name === "create_pdf") return await toolCreatePdf(call.input, ctx);
    if (call.name === "browser_open") return await toolBrowser("open", call.input, ctx);
    if (call.name === "browser_read") return await toolBrowser("read", call.input, ctx);
    if (call.name === "browser_click") return await toolBrowser("click", call.input, ctx);
    if (call.name === "browser_type") return await toolBrowser("type", call.input, ctx);
    if (call.name === "browser_press") return await toolBrowser("press", call.input, ctx);
    if (call.name === "browser_screenshot") return await toolBrowser("screenshot", call.input, ctx);
    if (call.name === "add_mcp_connector") return await toolAddMcpConnector(call.input, ctx);
    if (call.name === "remember") return await toolRemember(call.input, ctx);
    if (call.name === "recall") return await toolRecall(call.input, ctx);
    if (call.name === "generate_image") return await toolGenerateImage(call.input, ctx);
    return emptyEffects(`Unknown tool: ${call.name}`);
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "The tool failed.";
    return emptyEffects(message);
  }
}

async function toolCreateAgent(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const name = trimText(input.name, 80);
  if (!name) return emptyEffects("Enter a name for the agent.");
  const look = storedFlameLook(input.look === undefined || input.look === "" ? DEFAULT_AVATAR : input.look);
  if (!look) return emptyEffects("Choose a valid look such as aura.blue.knight.");
  const instructions = input.instructions === undefined || input.instructions === null ? "" : input.instructions;
  if (!isString(instructions) || instructions.length > 4000) return emptyEffects("The instructions are too long.");
  const scope = requestedScope(input.scope, ctx.isAdmin);
  if (!canCreateScope(ctx.isAdmin, scope)) return emptyEffects("You cannot create an agent in this scope.");
  const agent = await ctx.createAgent({ name, avatar: look, instructions: instructions.trim(), scope });
  return { ...emptyEffects(`Created ${agent.scope} agent ${agent.name} (${agent.id}).`), agents: [agent] };
}

async function resolveAgentIds(
  refs: string[] | null,
  ctx: WorkspaceToolContext,
): Promise<{ ids: string[] } | { error: string }> {
  if (!refs || refs.length === 0) return { error: "Choose at least one agent." };
  const visible = await ctx.listAgents();
  const ids: string[] = [];
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const ref of refs) {
    const match = resolveRosterAgent(ref, visible);
    if (!match) {
      missing.push(ref);
      continue;
    }
    if (!seen.has(match.id)) {
      seen.add(match.id);
      ids.push(match.id);
    }
  }
  if (missing.length > 0) {
    const roster = visible.map((agent) => `${agent.id}  ${agent.name}`).join("\n");
    return {
      error: `Agent not found: ${missing.join(", ")}. Visible agents:\n${roster || "(none)"}`,
    };
  }
  return { ids };
}

async function toolCreateGroup(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const name = trimText(input.name, 80);
  const resolved = await resolveAgentIds(stringList(input.agent_ids), ctx);
  if ("error" in resolved) return emptyEffects(resolved.error);
  let agentIds = resolved.ids;
  if (ctx.currentAgentId && !agentIds.includes(ctx.currentAgentId) && agentIds.length === 1) {
    agentIds = [ctx.currentAgentId, ...agentIds];
  }
  if (!name) return emptyEffects("Enter a name for the group.");
  if (agentIds.length < 2) return emptyEffects("A group needs at least two agents.");
  try {
    const group = await ctx.createGroup({ name, agentIds });
    return { ...emptyEffects(`Created group ${group.name} (${group.id}).`), groups: [group] };
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Could not create the group.";
    return emptyEffects(message);
  }
}

async function toolAddToGroup(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const groupId = trimText(input.group_id, 80);
  const resolved = await resolveAgentIds(stringList(input.agent_ids), ctx);
  if ("error" in resolved) return emptyEffects(resolved.error);
  if (!groupId) return emptyEffects("Choose a group.");
  try {
    const group = await ctx.addToGroup({ groupId, agentIds: resolved.ids });
    return { ...emptyEffects(`Updated group ${group.name}.`), groups: [group] };
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Could not update the group.";
    return emptyEffects(message);
  }
}

async function toolStartTask(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const prompt = trimText(input.prompt, 32_000);
  if (!prompt) return emptyEffects("Enter a prompt for the task.");
  const title = trimText(input.title, 80) ?? titleFrom(prompt);
  const agentId = isString(input.agent_id) && input.agent_id.trim() ? input.agent_id.trim() : ctx.currentAgentId;
  if (!agentId) return emptyEffects("Choose an agent for the task.");
  const task = await ctx.startTask({ title, prompt, agentId, conversationId: ctx.conversationId });
  return { ...emptyEffects(`Started task ${task.title} (${task.id}).`), tasks: [task] };
}

async function toolSaveFile(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const name = trimText(input.name, 200);
  if (!name) return emptyEffects("Enter a file name.");
  if (!isString(input.content)) return emptyEffects("Enter file content.");
  const folder = isString(input.folder) ? input.folder : "";
  const scope = requestedScope(input.scope, ctx.isAdmin);
  const file = await ctx.saveFile({ name, content: input.content, folder, scope });
  return { ...emptyEffects(`Saved ${file.scope} file ${file.name} (${file.id}).`), files: [file] };
}

async function toolReadFile(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const fileId = isString(input.file_id) ? input.file_id.trim() : undefined;
  const name = isString(input.name) ? input.name.trim() : undefined;
  if (!fileId && !name) return emptyEffects("Choose a file id or name.");
  const file = await ctx.readFile({ fileId, name });
  return emptyEffects(`File ${file.name}:\n${file.content}`);
}

async function toolListFiles(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const folder = isString(input.folder) ? input.folder : undefined;
  const scope = isAgentScope(input.scope) ? input.scope : undefined;
  const files = await ctx.listFiles({ folder, scope });
  if (files.length === 0) return emptyEffects("No files in the Library.");
  const lines = files.map(
    (file) => `${file.id}  ${file.scope}  ${file.folder ? `${file.folder}/` : ""}${file.name}  (${file.size} bytes)`,
  );
  return { ...emptyEffects(lines.join("\n")), files };
}

async function toolCreateSchedule(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const prompt = trimText(input.prompt, 32_000);
  if (!prompt) return emptyEffects("Enter a prompt for the schedule.");
  const hour = input.hour;
  const minute = input.minute === undefined ? 0 : input.minute;
  if (typeof hour !== "number" || !Number.isInteger(hour) || hour < 0 || hour > 23) {
    return emptyEffects("Hour must be an integer from 0 to 23.");
  }
  if (typeof minute !== "number" || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    return emptyEffects("Minute must be an integer from 0 to 59.");
  }
  const name = trimText(input.name, 80) ?? titleFrom(prompt);
  const timezone = isString(input.timezone) && input.timezone.trim() ? input.timezone.trim() : undefined;
  const agentId = isString(input.agent_id) && input.agent_id.trim() ? input.agent_id.trim() : ctx.currentAgentId;
  const groupId = isString(input.group_id) && input.group_id.trim() ? input.group_id.trim() : undefined;
  const schedule = await ctx.createSchedule({ name, prompt, hour, minute, timezone, agentId, groupId });
  return {
    ...emptyEffects(
      `Scheduled ${schedule.name} daily at ${pad(schedule.hour)}:${pad(schedule.minute)} ${schedule.timezone}.`,
    ),
    schedules: [schedule],
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

async function toolListAgents(ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const agents = await ctx.listAgents();
  if (agents.length === 0) return emptyEffects("No agents are visible on this workspace.");
  const lines = agents.map((agent) => {
    const current = agent.id === ctx.currentAgentId ? " (you)" : "";
    return `${agent.id}  ${agent.name}${current} (${agent.scope}): ${shortAgentDescription(agent.instructions)}`;
  });
  return emptyEffects(lines.join("\n"));
}

async function toolAskAgent(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const agent = trimText(input.agent, 80);
  const message = trimText(input.message, 32_000);
  if (!agent) return emptyEffects("Choose an agent to consult.");
  if (!message) return emptyEffects("Enter a message for the other agent.");
  const depth = ctx.askDepth ?? 0;
  if (depth >= ASK_AGENT_MAX_DEPTH) {
    return emptyEffects("The consultation depth limit was reached.");
  }
  const visible = await ctx.listAgents();
  const target = resolveRosterAgent(agent, visible);
  if (!target) return emptyEffects("That agent was not found.");
  if (target.id === ctx.currentAgentId) return emptyEffects("An agent cannot consult itself.");
  const reply = await ctx.askAgent(target.name, message);
  return emptyEffects(`${target.name} replied:\n${reply}`);
}

export function titleFrom(content: string): string {
  const line = content.trim().replace(/\s+/gu, " ");
  if (line.length <= 60) return line || "New chat";
  return `${line.slice(0, 59).trimEnd()}…`;
}

export function mentionedAgentIds(content: string, agents: readonly { id: string; name: string }[]): string[] {
  const ranked = [...agents].sort((a, b) => b.name.length - a.name.length);
  const found: string[] = [];
  const seen = new Set<string>();
  for (const agent of ranked) {
    const escaped = agent.name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const pattern = new RegExp(`@${escaped}(?=$|\\W)`, "iu");
    if (pattern.test(content) && !seen.has(agent.id)) {
      seen.add(agent.id);
      found.push(agent.id);
    }
  }
  return found;
}

export function nextRoundRobin(memberIds: readonly string[], lastId: string | null): string | null {
  if (memberIds.length === 0) return null;
  if (!lastId) return memberIds[0] ?? null;
  const index = memberIds.indexOf(lastId);
  if (index < 0) return memberIds[0] ?? null;
  return memberIds[(index + 1) % memberIds.length] ?? null;
}

export function agentsForReply(
  content: string,
  members: readonly { id: string; name: string }[],
  lastAgentId: string | null,
): string[] {
  const mentioned = mentionedAgentIds(content, members);
  if (mentioned.length > 0) return mentioned;
  const next = nextRoundRobin(
    members.map((item) => item.id),
    lastAgentId,
  );
  return next ? [next] : [];
}

export function recordFromUnknown(value: unknown): DynamicRecord {
  if (isDynamicRecord(value)) return value;
  if (isString(value)) {
    try {
      const parsed = JSON.parse(value);
      return isDynamicRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

async function toolWebSearch(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const query = trimText(input.query, 500);
  if (!query) return emptyEffects("Enter a search query.");
  if (!ctx.webSearch) return emptyEffects("Web search is not configured.");
  return emptyEffects(await ctx.webSearch(query));
}

async function toolFetchUrl(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const url = trimText(input.url, 2000);
  if (!url) return emptyEffects("Enter a URL.");
  if (!ctx.fetchUrl) return emptyEffects("URL fetching is not available.");
  return emptyEffects(await ctx.fetchUrl(url));
}

function mediaReply(label: string, file: StoredMediaFile): string {
  return `${label} with ${file.model}: ${file.folder ? `${file.folder}/` : ""}${file.name} (${file.id}).\n\n![${file.name}](${file.downloadPath})`;
}

async function toolGenerateSpeech(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const text = trimText(input.text, 4000);
  if (!text) return emptyEffects("Enter the text to speak.");
  if (!ctx.generateSpeech) return emptyEffects("Speech generation is not available on this server.");
  const voice = isString(input.voice) && input.voice.trim() ? input.voice.trim() : undefined;
  const name = isString(input.name) && input.name.trim() ? input.name.trim() : undefined;
  try {
    const file = await ctx.generateSpeech({ text, voice, name });
    return { ...emptyEffects(mediaReply("Generated speech", file)), files: [file] };
  } catch (error) {
    return emptyEffects(error instanceof Error && error.message ? error.message : "Speech generation failed.");
  }
}

export function pdfReply(title: string, file: StoredMediaFile): string {
  return `Saved the PDF "${title}" to your Library as ${file.folder ? `${file.folder}/` : ""}${file.name}.\n\n[${file.name}](${file.downloadPath})`;
}

async function toolCreatePdf(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const title = trimText(input.title, 200);
  const body = isString(input.body) ? input.body.trim() : "";
  if (!title) return emptyEffects("Enter a title for the PDF.");
  if (!body) return emptyEffects("Enter the text for the PDF.");
  if (!ctx.renderReport) return emptyEffects("PDF generation is not available on this server.");
  const name = isString(input.name) && input.name.trim() ? input.name.trim() : undefined;
  try {
    const file = await ctx.renderReport({ title, body, name });
    return { ...emptyEffects(pdfReply(title, file)), files: [file] };
  } catch (error) {
    return emptyEffects(error instanceof Error && error.message ? error.message : "PDF generation failed.");
  }
}

async function toolGenerateVideo(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const prompt = trimText(input.prompt, 2000);
  if (!prompt) return emptyEffects("Describe the video to generate.");
  if (!ctx.generateVideo) return emptyEffects("Video generation is not available on this server.");
  const seconds = Number(input.duration_seconds);
  const durationSeconds = seconds === 4 || seconds === 6 || seconds === 8 ? seconds : 8;
  const aspectRatio = input.aspect_ratio === "9:16" ? "9:16" : "16:9";
  const name = isString(input.name) && input.name.trim() ? input.name.trim() : undefined;
  try {
    const file = await ctx.generateVideo({ prompt, durationSeconds, aspectRatio, name });
    return { ...emptyEffects(mediaReply("Generated video", file)), files: [file] };
  } catch (error) {
    return emptyEffects(error instanceof Error && error.message ? error.message : "Video generation failed.");
  }
}

async function toolBrowser(
  action: BrowserToolAction,
  input: DynamicRecord,
  ctx: WorkspaceToolContext,
): Promise<ToolEffects> {
  if (!ctx.browserAction) return emptyEffects("The browser is not available on this server.");
  const url = isString(input.url) && input.url.trim() ? input.url.trim().slice(0, 2000) : undefined;
  const target = isString(input.target) && input.target.trim() ? input.target.trim().slice(0, 300) : undefined;
  const text = isString(input.text) ? input.text.slice(0, 2000) : undefined;
  const key = isString(input.key) && input.key.trim() ? input.key.trim().slice(0, 30) : undefined;
  const name = isString(input.name) && input.name.trim() ? input.name.trim() : undefined;
  if (action === "open" && !url) return emptyEffects("Send the page URL to open.");
  if (action === "click" && !target) return emptyEffects("Say what to click.");
  if (action === "type" && (!target || text === undefined))
    return emptyEffects("Say which field and the text to type.");
  if (action === "press" && !key) return emptyEffects("Say which key to press.");
  try {
    const result = await ctx.browserAction({
      action,
      url,
      target,
      text,
      submit: input.submit === true,
      key,
      name,
    });
    return { ...emptyEffects(result.text), files: result.file ? [result.file] : [] };
  } catch (error) {
    return emptyEffects(error instanceof Error && error.message ? error.message : "The browser action failed.");
  }
}

async function toolAddMcpConnector(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const url = trimText(input.url, 2000);
  if (!url) return emptyEffects("Send the MCP server's https URL.");
  if (!ctx.addMcpConnector) return emptyEffects("MCP connectors can't be added from this chat.");
  const name = trimText(input.name, 80);
  return emptyEffects(await ctx.addMcpConnector({ url, ...(name ? { name } : {}) }));
}

async function toolRemember(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const content = trimText(input.content, 2000);
  if (!content) return emptyEffects("Enter something to remember.");
  if (!ctx.remember) return emptyEffects("Memory is not available for this agent.");
  const saved = await ctx.remember(content);
  return emptyEffects(`Remembered: ${saved.content}`);
}

async function toolRecall(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const query = trimText(input.query, 500);
  if (!query) return emptyEffects("Enter a memory query.");
  if (!ctx.recall) return emptyEffects("Memory is not available for this agent.");
  const memories = await ctx.recall(query);
  if (memories.length === 0) return emptyEffects("No matching memories.");
  return emptyEffects(memories.map((item) => `- ${item.content}`).join("\n"));
}

async function toolGenerateImage(input: DynamicRecord, ctx: WorkspaceToolContext): Promise<ToolEffects> {
  const prompt = trimText(input.prompt, 4000);
  if (!prompt) return emptyEffects("Enter a prompt for the image.");
  if (!ctx.generateImage) return emptyEffects("Image generation is not available on this server.");
  const name = isString(input.name) ? input.name.trim() : undefined;
  try {
    const file = await ctx.generateImage({ prompt, name: name || undefined });
    return {
      ...emptyEffects(
        `Generated image with ${file.model}: ${file.folder ? `${file.folder}/` : ""}${file.name} (${file.id}). Open Library or ${file.downloadPath}\n\n![${file.name}](${file.downloadPath})`,
      ),
      files: [file],
    };
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Image generation failed.";
    return emptyEffects(message);
  }
}
