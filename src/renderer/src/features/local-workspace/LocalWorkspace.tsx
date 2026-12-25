import {
  Button,
  Dialog,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  Textarea,
  toast,
  X,
} from "@openbot/ui";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, For, onSettled, Show } from "solid-js";
import { FLAME_COLOR_LABELS, FLAME_SHAPE_LABELS, FLAME_STYLE_LABELS, FlameAvatar } from "./FlameAvatar";
import {
  type AgentScope,
  createLocalWorkspaceApi,
  DEFAULT_AGENT_LOOK,
  encodeAgentLook,
  FLAME_COLORS,
  FLAME_SHAPES,
  FLAME_STYLES,
  type FlameColor,
  type FlameShape,
  type FlameStyle,
  type LocalAgent,
  type LocalConversation,
  type LocalFile,
  type LocalGroup,
  type LocalMcpServer,
  type LocalMemory,
  type LocalMessage,
  type LocalProvider,
  type LocalSchedule,
  type LocalSettings,
  type LocalTask,
  LocalWorkspaceError,
  type McpTransport,
  SEARCH_PROVIDERS,
  type SearchProvider,
} from "./local-workspace-api";
import "./local-workspace.css";

/**
 * Library files the agent wrote as markdown, e.g. ![shop.png](/api/browser/v1/local/library/<id>/content).
 * The file extension in the alt text decides whether the chat shows a picture, a player, or a video.
 */
const LIBRARY_MEDIA_PATTERN = /(!?)\[([^\]\n]{0,200})\]\((\/api\/browser\/v1\/local\/library\/[^)\s]{1,200})\)/gu;
const AUDIO_EXTENSION = /\.(wav|mp3|ogg|m4a)$/iu;
const VIDEO_EXTENSION = /\.(mp4|webm|mov)$/iu;

type MessagePart =
  | { kind: "text"; text: string }
  | { kind: "image" | "audio" | "video" | "file"; alt: string; src: string };

/** `![x](library)` shows media in place; a plain `[x](library)` link is a file to download (e.g. a PDF). */
function messageParts(content: string): MessagePart[] {
  const parts: MessagePart[] = [];
  let last = 0;
  for (const match of content.matchAll(LIBRARY_MEDIA_PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ kind: "text", text: content.slice(last, index) });
    const isMedia = match[1] === "!";
    const alt = match[2] ?? "";
    const src = match[3] ?? "";
    const kind = !isMedia
      ? "file"
      : AUDIO_EXTENSION.test(alt)
        ? "audio"
        : VIDEO_EXTENSION.test(alt)
          ? "video"
          : "image";
    parts.push({ kind, alt, src });
    last = index + match[0].length;
  }
  if (last < content.length) parts.push({ kind: "text", text: content.slice(last) });
  return parts;
}

function MessageContent(props: { content: string }) {
  return (
    <For each={messageParts(props.content)}>
      {(part) => {
        if (part.kind === "text") return part.text;
        if (part.kind === "file") {
          return (
            <a class="lw-bubble-file" href={part.src} download={part.alt}>
              {part.alt}
            </a>
          );
        }
        if (part.kind === "audio") {
          return (
            <audio class="lw-bubble-media" controls preload="none" src={part.src} aria-label={part.alt}>
              <track kind="captions" />
            </audio>
          );
        }
        if (part.kind === "video") {
          return (
            <video class="lw-bubble-media" controls preload="metadata" src={part.src} aria-label={part.alt}>
              <track kind="captions" />
            </video>
          );
        }
        return <img class="lw-bubble-image" src={part.src} alt={part.alt} loading="lazy" />;
      }}
    </For>
  );
}

interface Copy {
  agents: string;
  groups: string;
  recent: string;
  tasks: string;
  newAgent: string;
  newGroup: string;
  newChat: string;
  settings: string;
  signOut: string;
  cancel: string;
  emptyRecent: string;
  emptyGroups: string;
  actionTitle: string;
  actionBody: string;
  suggestions: readonly string[];
  composer: string;
  send: string;
  runTask: string;
  attach: string;
  settingsTitle: string;
  settingsBody: string;
  preferences: string;
  connectors: string;
  library: string;
  schedules: string;
  provider: string;
  apiKey: string;
  keySaved: string;
  keyPlaceholder: string;
  saveKey: string;
  keySavedToast: string;
  createTitle: string;
  createBody: string;
  name: string;
  namePlaceholder: string;
  defaultName: string;
  flameStyle: string;
  flameColor: string;
  silhouette: string;
  instructions: string;
  agentModel: string;
  agentModelDefault: string;
  agentModelId: string;
  agentModelSavedToast: string;
  create: string;
  createdToast: string;
  groupCreatedToast: string;
  needKey: string;
  needAgent: string;
  language: string;
  scope: string;
  personal: string;
  shared: string;
  groupBody: string;
  groupName: string;
  members: string;
  mentionHint: string;
  taskQueued: string;
  taskRunning: string;
  taskDone: string;
  taskFailed: string;
  taskCancelled: string;
  cancelTask: string;
  connectorBody: string;
  connectorUrl: string;
  connectorTransport: string;
  http: string;
  sse: string;
  authToken: string;
  authHeader: string;
  addConnector: string;
  connectorAdded: string;
  toolsLabel: string;
  allowAgents: string;
  libraryBody: string;
  upload: string;
  folder: string;
  deleteFile: string;
  attachSelected: string;
  scheduleBody: string;
  dailyAt: string;
  timezone: string;
  prompt: string;
  pause: string;
  resume: string;
  addSchedule: string;
  scheduleAdded: string;
  defaultTimezone: string;
  search: string;
  searchBody: string;
  searchProvider: string;
  searchKey: string;
  searchEndpoint: string;
  searchSaved: string;
  searchSavedToast: string;
  memories: string;
  memoriesBody: string;
  emptyMemories: string;
  deleteMemory: string;
}

const COPY: Record<"en" | "th", Copy> = {
  en: {
    agents: "Agents",
    groups: "Groups",
    recent: "Recent",
    tasks: "Tasks",
    newAgent: "New agent",
    newGroup: "New group",
    newChat: "New chat",
    settings: "Settings",
    signOut: "Sign out",
    cancel: "Cancel",
    emptyRecent: "No conversations yet",
    emptyGroups: "No groups yet",
    actionTitle: "Start a conversation",
    actionBody:
      "Pick an agent or group, then ask a question. Use @Name in a group, or the next agent will reply in turn.",
    suggestions: ["Summarize this idea", "Help me draft a reply", "Plan the next steps"],
    composer: "Message",
    send: "Send",
    runTask: "Run in background",
    attach: "Attach",
    settingsTitle: "Settings",
    settingsBody:
      "Choose one provider and enter its API key. Ollama needs no real key — leave it blank. Keys stay on this server only.",
    preferences: "Preferences",
    connectors: "Connectors",
    library: "Library",
    schedules: "Schedules",
    provider: "Provider",
    apiKey: "API key",
    keySaved: "A key is saved, ending in",
    keyPlaceholder: "Paste a key, or leave blank to keep the saved one",
    saveKey: "Save",
    keySavedToast: "API key saved",
    createTitle: "New agent",
    createBody: "Name the agent, then choose a flame style, color and silhouette.",
    name: "Name",
    namePlaceholder: "Ash",
    defaultName: "Agent",
    flameStyle: "Flame style",
    flameColor: "Flame color",
    silhouette: "Silhouette",
    instructions: "Instructions (optional)",
    agentModel: "AI model for this agent",
    agentModelDefault: "Account default",
    agentModelId: "Model id (optional)",
    agentModelSavedToast: "This agent's model updated",
    create: "Create",
    createdToast: "Agent created",
    groupCreatedToast: "Group created",
    needKey: "Add an API key in Settings before you chat.",
    needAgent: "Create an agent to start chatting.",
    language: "Language",
    scope: "Scope",
    personal: "Personal",
    shared: "Shared",
    groupBody: "Name the room and choose at least two agents. Shared and personal agents can be mixed.",
    groupName: "Group name",
    members: "Members",
    mentionHint: "Tip: @Name to mention an agent, or leave it blank to rotate.",
    taskQueued: "Queued",
    taskRunning: "Running",
    taskDone: "Done",
    taskFailed: "Failed",
    taskCancelled: "Cancelled",
    cancelTask: "Cancel",
    connectorBody: "Add a remote MCP server (HTTP or SSE). The token is encrypted and never shown again.",
    connectorUrl: "Server URL",
    connectorTransport: "Transport",
    http: "Streamable HTTP",
    sse: "SSE",
    authToken: "Auth token (optional)",
    authHeader: "Header name",
    addConnector: "Add connector",
    connectorAdded: "Connector added",
    toolsLabel: "Tools",
    allowAgents: "Allow agents",
    libraryBody:
      "Upload files to a personal or shared folder. Attach them to a chat, or let agents read and write them.",
    upload: "Upload",
    folder: "Folder",
    deleteFile: "Delete",
    attachSelected: "Attach to chat",
    scheduleBody: "Run a saved prompt every day. The default timezone is Asia/Bangkok.",
    dailyAt: "Daily at",
    timezone: "Timezone",
    prompt: "Prompt",
    pause: "Pause",
    resume: "Resume",
    addSchedule: "Add schedule",
    scheduleAdded: "Schedule added",
    defaultTimezone: "Asia/Bangkok",
    search: "Search",
    searchBody:
      "Choose Brave, Tavily or SearXNG so agents can search the web. Keys are encrypted on this server and never shown again in full.",
    searchProvider: "Search provider",
    searchKey: "Search API key",
    searchEndpoint: "SearXNG URL",
    searchSaved: "A search key is saved, ending in",
    searchSavedToast: "Search settings saved",
    memories: "Memories",
    memoriesBody: "Long-term memories saved by each agent. Delete any that should no longer be kept.",
    emptyMemories: "No memories yet",
    deleteMemory: "Delete",
  },
  th: {
    agents: "เอเจนต์",
    groups: "กลุ่ม",
    recent: "ล่าสุด",
    tasks: "งานพื้นหลัง",
    newAgent: "เอเจนต์ใหม่",
    newGroup: "กลุ่มใหม่",
    newChat: "แชทใหม่",
    settings: "การตั้งค่า",
    signOut: "ออกจากระบบ",
    cancel: "ยกเลิก",
    emptyRecent: "ยังไม่มีบทสนทนา",
    emptyGroups: "ยังไม่มีกลุ่ม",
    actionTitle: "เริ่มบทสนทนา",
    actionBody: "เลือกเอเจนต์หรือกลุ่ม แล้วถามคำถาม ในกลุ่มใช้ @ชื่อ หรือให้เอเจนต์ผลัดกันตอบ",
    suggestions: ["สรุปไอเดียนี้", "ช่วยร่างข้อความตอบ", "วางแผนขั้นตอนถัดไป"],
    composer: "ข้อความ",
    send: "ส่ง",
    runTask: "รันพื้นหลัง",
    attach: "แนบไฟล์",
    settingsTitle: "การตั้งค่า",
    settingsBody: "เลือกผู้ให้บริการหนึ่งรายแล้วใส่คีย์ API — Ollama ไม่ต้องใส่คีย์จริง เว้นว่างได้ คีย์ถูกเก็บที่เซิร์ฟเวอร์นี้เท่านั้น",
    preferences: "การปรับแต่ง",
    connectors: "ตัวเชื่อมต่อ",
    library: "คลังไฟล์",
    schedules: "ตารางงาน",
    provider: "ผู้ให้บริการ",
    apiKey: "คีย์ API",
    keySaved: "มีคีย์ที่บันทึกไว้ ลงท้ายด้วย",
    keyPlaceholder: "วางคีย์ใหม่ หรือเว้นว่างเพื่อใช้คีย์ที่บันทึกไว้",
    saveKey: "บันทึก",
    keySavedToast: "บันทึกคีย์ API แล้ว",
    createTitle: "เอเจนต์ใหม่",
    createBody: "ตั้งชื่อเอเจนต์ แล้วเลือกรูปแบบเปลวไฟ สี และเงาร่าง",
    name: "ชื่อ",
    namePlaceholder: "Ash",
    defaultName: "เอเจนต์",
    flameStyle: "รูปแบบเปลวไฟ",
    flameColor: "สีเปลวไฟ",
    silhouette: "เงาร่าง",
    instructions: "คำสั่ง (ไม่บังคับ)",
    agentModel: "โมเดล AI ของเอเจนต์นี้",
    agentModelDefault: "ตามค่าเริ่มต้นของบัญชี",
    agentModelId: "ชื่อโมเดล (ไม่บังคับ)",
    agentModelSavedToast: "เปลี่ยนโมเดลของเอเจนต์นี้แล้ว",
    create: "สร้าง",
    createdToast: "สร้างเอเจนต์แล้ว",
    groupCreatedToast: "สร้างกลุ่มแล้ว",
    needKey: "เพิ่มคีย์ API ในการตั้งค่าก่อนเริ่มแชท",
    needAgent: "สร้างเอเจนต์เพื่อเริ่มแชท",
    language: "ภาษา",
    scope: "ขอบเขต",
    personal: "ส่วนตัว",
    shared: "ใช้ร่วมกัน",
    groupBody: "ตั้งชื่อห้องแล้วเลือกอย่างน้อยสองเอเจนต์ ผสมเอเจนต์ส่วนตัวกับที่ใช้ร่วมกันได้",
    groupName: "ชื่อกลุ่ม",
    members: "สมาชิก",
    mentionHint: "ทิป: พิมพ์ @ชื่อ เพื่อเรียกเอเจนต์ หรือเว้นว่างเพื่อให้ผลัดกันตอบ",
    taskQueued: "รอคิว",
    taskRunning: "กำลังทำ",
    taskDone: "เสร็จแล้ว",
    taskFailed: "ล้มเหลว",
    taskCancelled: "ยกเลิกแล้ว",
    cancelTask: "ยกเลิก",
    connectorBody: "เพิ่มเซิร์ฟเวอร์ MCP ระยะไกล (HTTP หรือ SSE) โทเค็นถูกเข้ารหัสและจะไม่แสดงอีก",
    connectorUrl: "URL ของเซิร์ฟเวอร์",
    connectorTransport: "โปรโตคอล",
    http: "Streamable HTTP",
    sse: "SSE",
    authToken: "โทเค็นยืนยันตัวตน (ไม่บังคับ)",
    authHeader: "ชื่อเฮดเดอร์",
    addConnector: "เพิ่มตัวเชื่อมต่อ",
    connectorAdded: "เพิ่มตัวเชื่อมต่อแล้ว",
    toolsLabel: "เครื่องมือ",
    allowAgents: "อนุญาตเอเจนต์",
    libraryBody: "อัปโหลดไฟล์ไปยังโฟลเดอร์ส่วนตัวหรือที่ใช้ร่วมกัน แนบในแชท หรือให้เอเจนต์อ่านและเขียนได้",
    upload: "อัปโหลด",
    folder: "โฟลเดอร์",
    deleteFile: "ลบ",
    attachSelected: "แนบในแชท",
    scheduleBody: "ให้รันพรอมต์ที่บันทึกไว้ทุกวัน เขตเวลาเริ่มต้นคือ Asia/Bangkok",
    dailyAt: "ทุกวันเวลา",
    timezone: "เขตเวลา",
    prompt: "พรอมต์",
    pause: "หยุดชั่วคราว",
    resume: "ดำเนินต่อ",
    addSchedule: "เพิ่มตาราง",
    scheduleAdded: "เพิ่มตารางแล้ว",
    defaultTimezone: "Asia/Bangkok",
    search: "ค้นหา",
    searchBody: "เลือก Brave, Tavily หรือ SearXNG เพื่อให้เอเจนต์ค้นเว็บได้ คีย์ถูกเข้ารหัสบนเซิร์ฟเวอร์นี้ และจะไม่แสดงทั้งหมดอีก",
    searchProvider: "ผู้ให้บริการค้นหา",
    searchKey: "คีย์ API สำหรับค้นหา",
    searchEndpoint: "URL ของ SearXNG",
    searchSaved: "มีคีย์ค้นหาที่บันทึกไว้ ลงท้ายด้วย",
    searchSavedToast: "บันทึกการค้นหาแล้ว",
    memories: "ความจำ",
    memoriesBody: "ความจำระยะยาวที่แต่ละเอเจนต์บันทึกไว้ ลบรายการที่ไม่ต้องการเก็บต่อ",
    emptyMemories: "ยังไม่มีความจำ",
    deleteMemory: "ลบ",
  },
};

const PROVIDERS: LocalProvider[] = ["anthropic", "gemini", "openai", "ollama"];
type AgentProviderChoice = "default" | LocalProvider;
const AGENT_PROVIDER_CHOICES: AgentProviderChoice[] = ["default", ...PROVIDERS];
const PROVIDER_LABELS: Record<LocalProvider, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Gemini",
  ollama: "Ollama",
};
const SEARCH_LABELS: Record<SearchProvider, string> = {
  brave: "Brave",
  tavily: "Tavily",
  searxng: "SearXNG",
};
const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "th", label: "ไทย" },
] as const;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MINUTES = [0, 15, 30, 45];

function ToggleGroup<T extends string>(props: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  items: { value: T; label: string; leading?: JSX.Element }[];
}): JSX.Element {
  return (
    <div class="lw-field-group">
      <p class="ui-label">{props.label}</p>
      <div class="lw-toggle-group" role="radiogroup" aria-label={props.label}>
        <For each={props.items}>
          {(item) => (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="lw-toggle"
              aria-pressed={item.value === props.value ? "true" : "false"}
              data-state={item.value === props.value ? "on" : "off"}
              onClick={() => props.onChange(item.value)}
            >
              {item.leading}
              {item.label}
            </Button>
          )}
        </For>
      </div>
    </div>
  );
}

function taskLabel(status: LocalTask["status"], copy: Copy): string {
  if (status === "queued") return copy.taskQueued;
  if (status === "running") return copy.taskRunning;
  if (status === "failed") return copy.taskFailed;
  if (status === "cancelled") return copy.taskCancelled;
  return copy.taskDone;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function LocalWorkspace(props: {
  accountEmail: string;
  accountFetch: typeof fetch;
  onLogout: () => void | Promise<void>;
  language: string;
  onChangeLanguage: (language: "en" | "th") => void;
}) {
  const api = createLocalWorkspaceApi(props.accountFetch);
  const text = () => (props.language.toLowerCase().startsWith("th") ? COPY.th : COPY.en);
  const locale = () => (props.language.toLowerCase().startsWith("th") ? "th" : "en");
  const [settings, setSettings] = createSignal<LocalSettings | null>(null);
  const [agents, setAgents] = createSignal<LocalAgent[]>([]);
  const [groups, setGroups] = createSignal<LocalGroup[]>([]);
  const [conversations, setConversations] = createSignal<LocalConversation[]>([]);
  const [tasks, setTasks] = createSignal<LocalTask[]>([]);
  const [files, setFiles] = createSignal<LocalFile[]>([]);
  const [schedules, setSchedules] = createSignal<LocalSchedule[]>([]);
  const [mcpServers, setMcpServers] = createSignal<LocalMcpServer[]>([]);
  const [memories, setMemories] = createSignal<LocalMemory[]>([]);
  const [agentId, setAgentId] = createSignal<string | null>(null);
  const [groupId, setGroupId] = createSignal<string | null>(null);
  const [conversationId, setConversationId] = createSignal<string | null>(null);
  const [messages, setMessages] = createSignal<LocalMessage[]>([]);
  const [attachedIds, setAttachedIds] = createSignal<string[]>([]);
  const [createOpen, setCreateOpen] = createSignal(false);
  const [groupOpen, setGroupOpen] = createSignal(false);
  const [libraryOpen, setLibraryOpen] = createSignal(false);
  const [scheduleOpen, setScheduleOpen] = createSignal(false);
  const [settingsOpen, setSettingsOpen] = createSignal(false);
  const [settingsTab, setSettingsTab] = createSignal("key");
  const [draft, setDraft] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [provider, setProvider] = createSignal<LocalProvider>("anthropic");
  const [apiKey, setApiKey] = createSignal("");
  const [newName, setNewName] = createSignal("");
  const [newStyle, setNewStyle] = createSignal<FlameStyle>(DEFAULT_AGENT_LOOK.style);
  const [newColor, setNewColor] = createSignal<FlameColor>(DEFAULT_AGENT_LOOK.color);
  const [newShape, setNewShape] = createSignal<FlameShape>(DEFAULT_AGENT_LOOK.shape);
  const [newInstructions, setNewInstructions] = createSignal("");
  const [newScope, setNewScope] = createSignal<AgentScope>("personal");
  const [newProvider, setNewProvider] = createSignal<AgentProviderChoice>("default");
  const [newModel, setNewModel] = createSignal("");
  const [groupName, setGroupName] = createSignal("");
  const [groupMembers, setGroupMembers] = createSignal<string[]>([]);
  const [mcpName, setMcpName] = createSignal("");
  const [mcpUrl, setMcpUrl] = createSignal("");
  const [mcpTransport, setMcpTransport] = createSignal<McpTransport>("http");
  const [mcpToken, setMcpToken] = createSignal("");
  const [mcpHeader, setMcpHeader] = createSignal("Authorization");
  const [fileFolder, setFileFolder] = createSignal("");
  const [fileName, setFileName] = createSignal("");
  const [fileContent, setFileContent] = createSignal("");
  const [fileScope, setFileScope] = createSignal<AgentScope>("personal");
  const [scheduleName, setScheduleName] = createSignal("");
  const [schedulePrompt, setSchedulePrompt] = createSignal("");
  const [scheduleHour, setScheduleHour] = createSignal(8);
  const [scheduleMinute, setScheduleMinute] = createSignal(0);
  const [searchProvider, setSearchProvider] = createSignal<SearchProvider>("brave");
  const [searchKey, setSearchKey] = createSignal("");
  const [searchEndpoint, setSearchEndpoint] = createSignal("");
  const newLook = () => ({ style: newStyle(), color: newColor(), shape: newShape() });
  let transcript: HTMLDivElement | undefined;
  let composer: HTMLTextAreaElement | undefined;

  const selectedAgent = () => agents().find((agent) => agent.id === agentId()) ?? null;
  const selectedGroup = () => groups().find((group) => group.id === groupId()) ?? null;
  const isAdmin = () => settings()?.isAdmin === true;
  const recent = () => {
    const currentGroup = groupId();
    const currentAgent = agentId();
    const list = conversations();
    if (currentGroup) return list.filter((item) => item.groupId === currentGroup);
    if (currentAgent) return list.filter((item) => item.agentId === currentAgent && !item.groupId);
    return list;
  };
  const canChat = () => Boolean(settings()?.keyPresent && (selectedAgent() || selectedGroup()));

  function report(error: unknown) {
    toast.error(error instanceof LocalWorkspaceError || error instanceof Error ? error.message : "Request failed", {
      error,
    });
  }

  function mergeAgents(incoming: LocalAgent[]) {
    if (incoming.length === 0) return;
    setAgents((current) => {
      const next = [...incoming, ...current.filter((agent) => !incoming.some((item) => item.id === agent.id))];
      return next;
    });
  }

  async function refresh(selectAgentId?: string | null, selectGroupId?: string | null) {
    const [
      nextSettings,
      nextAgents,
      nextGroups,
      nextConversations,
      nextTasks,
      nextFiles,
      nextSchedules,
      nextMcp,
      nextMemories,
    ] = await Promise.all([
      api.getSettings(),
      api.listAgents(),
      api.listGroups(),
      api.listConversations(),
      api.listTasks(),
      api.listFiles(),
      api.listSchedules(),
      api.listMcpServers(),
      api.listMemories(),
    ]);
    setSettings(nextSettings);
    if (nextSettings.provider) setProvider(nextSettings.provider);
    if (nextSettings.searchProvider) setSearchProvider(nextSettings.searchProvider);
    if (nextSettings.searchEndpoint) setSearchEndpoint(nextSettings.searchEndpoint);
    setAgents(nextAgents.agents);
    setGroups(nextGroups.groups);
    setConversations(nextConversations.conversations);
    setTasks(nextTasks.tasks);
    setFiles(nextFiles.files);
    setSchedules(nextSchedules.schedules);
    setMcpServers(nextMcp.servers);
    setMemories(nextMemories.memories);
    const preferredGroup = selectGroupId ?? groupId();
    const nextGroup = nextGroups.groups.find((group) => group.id === preferredGroup) ?? null;
    if (nextGroup && (selectGroupId || groupId())) {
      setGroupId(nextGroup.id);
      setAgentId(null);
    } else {
      const preferred = selectAgentId ?? agentId();
      const nextAgent = nextAgents.agents.find((agent) => agent.id === preferred) ?? nextAgents.agents[0] ?? null;
      setAgentId(nextAgent?.id ?? null);
      setGroupId(null);
    }
    if (!nextSettings.keyPresent) setSettingsOpen(true);
    else if (nextAgents.agents.length === 0) setCreateOpen(true);
    return nextAgents.agents[0] ?? null;
  }

  async function refreshLive() {
    const [nextTasks, nextConversations] = await Promise.all([api.listTasks(), api.listConversations()]);
    setTasks(nextTasks.tasks);
    setConversations(nextConversations.conversations);
    const openId = conversationId();
    if (
      openId &&
      nextTasks.tasks.some(
        (task) =>
          task.conversationId === openId &&
          (task.status === "queued" || task.status === "running" || task.status === "completed"),
      )
    ) {
      const result = await api.getConversation(openId);
      setMessages(result.messages);
    }
  }

  async function openConversation(id: string) {
    const result = await api.getConversation(id);
    setConversationId(result.conversation.id);
    setGroupId(result.conversation.groupId);
    setAgentId(result.conversation.groupId ? null : result.conversation.agentId);
    setMessages(result.messages);
  }

  async function startChat(target: { agent?: LocalAgent; group?: LocalGroup }) {
    const result = target.group
      ? await api.createConversation({ groupId: target.group.id })
      : await api.createConversation({ agentId: target.agent?.id });
    setConversations((current) => [
      result.conversation,
      ...current.filter((item) => item.id !== result.conversation.id),
    ]);
    setConversationId(result.conversation.id);
    setGroupId(target.group?.id ?? null);
    setAgentId(target.group ? null : (target.agent?.id ?? null));
    setMessages([]);
  }

  async function chooseAgent(agent: LocalAgent) {
    setAgentId(agent.id);
    setGroupId(null);
    const latest = conversations().find((item) => item.agentId === agent.id && !item.groupId);
    if (latest) await openConversation(latest.id);
    else await startChat({ agent });
  }

  async function chooseGroup(group: LocalGroup) {
    setGroupId(group.id);
    setAgentId(null);
    const latest = conversations().find((item) => item.groupId === group.id);
    if (latest) await openConversation(latest.id);
    else await startChat({ group });
  }

  async function send(textValue = draft()) {
    const content = textValue.trim();
    const agent = selectedAgent();
    const group = selectedGroup();
    if (!content || (!agent && !group) || busy()) return;
    setBusy(true);
    try {
      let currentId = conversationId();
      if (!currentId) {
        const created = group
          ? await api.createConversation({ groupId: group.id })
          : await api.createConversation({ agentId: agent?.id });
        currentId = created.conversation.id;
        setConversationId(currentId);
        setConversations((current) => [created.conversation, ...current]);
      }
      setDraft("");
      const pending: LocalMessage = {
        id: `local-${Date.now()}`,
        role: "user",
        content,
        agentId: null,
        createdAt: Date.now(),
      };
      setMessages((current) => [...current, pending]);
      const result = await api.sendMessage(currentId, content, attachedIds());
      setAttachedIds([]);
      setMessages((current) => {
        const withoutPending = current.filter((item) => item.id !== pending.id);
        return [...withoutPending, result.message, ...result.replies];
      });
      setConversations((current) => [
        result.conversation,
        ...current.filter((item) => item.id !== result.conversation.id),
      ]);
      mergeAgents(result.agents);
      if (result.groups.length > 0)
        setGroups((current) => [
          ...result.groups,
          ...current.filter((item) => !result.groups.some((groupItem) => groupItem.id === item.id)),
        ]);
      if (result.tasks.length > 0)
        setTasks((current) => [
          ...result.tasks,
          ...current.filter((item) => !result.tasks.some((task) => task.id === item.id)),
        ]);
      if (result.files.length > 0)
        setFiles((current) => [
          ...result.files,
          ...current.filter((item) => !result.files.some((file) => file.id === item.id)),
        ]);
      if (result.schedules.length > 0) {
        setSchedules((current) => [
          ...result.schedules,
          ...current.filter((item) => !result.schedules.some((schedule) => schedule.id === item.id)),
        ]);
      }
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
      composer?.focus();
    }
  }

  async function runBackground() {
    const prompt = draft().trim();
    const agent =
      selectedAgent() ??
      (selectedGroup() ? agents().find((item) => selectedGroup()?.agentIds.includes(item.id)) : null);
    if (!prompt || !agent || busy()) return;
    setBusy(true);
    try {
      let currentId = conversationId();
      if (!currentId) {
        const created = selectedGroup()
          ? await api.createConversation({ groupId: selectedGroup()?.id })
          : await api.createConversation({ agentId: agent.id });
        currentId = created.conversation.id;
        setConversationId(currentId);
        setConversations((current) => [created.conversation, ...current]);
      }
      const result = await api.startTask({ prompt, agentId: agent.id, conversationId: currentId });
      setTasks((current) => [result.task, ...current.filter((item) => item.id !== result.task.id)]);
      setDraft("");
      toast.success(text().taskQueued);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  function resetCreateForm() {
    setNewName("");
    setNewStyle(DEFAULT_AGENT_LOOK.style);
    setNewColor(DEFAULT_AGENT_LOOK.color);
    setNewShape(DEFAULT_AGENT_LOOK.shape);
    setNewInstructions("");
    setNewScope("personal");
    setNewProvider("default");
    setNewModel("");
  }

  const providerChoiceLabel = (choice: AgentProviderChoice) =>
    choice === "default" ? text().agentModelDefault : PROVIDER_LABELS[choice];

  // Each agent keeps its own provider/model, so changing one agent never touches the others.
  async function setAgentProvider(agent: LocalAgent, choice: AgentProviderChoice) {
    const next = choice === "default" ? null : choice;
    if ((agent.provider ?? null) === next) return;
    setBusy(true);
    try {
      const result = await api.updateAgent(agent.id, { provider: next, model: null });
      setAgents((current) => current.map((item) => (item.id === agent.id ? result.agent : item)));
      toast.success(text().agentModelSavedToast);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  async function createAgent() {
    setBusy(true);
    try {
      const choice = newProvider();
      const result = await api.createAgent({
        name: newName().trim() || text().defaultName,
        avatar: encodeAgentLook(newLook()),
        instructions: newInstructions(),
        scope: isAdmin() ? newScope() : "personal",
        ...(choice === "default"
          ? {}
          : { provider: choice, ...(newModel().trim() ? { model: newModel().trim() } : {}) }),
      });
      setAgents((current) => [result.agent, ...current]);
      resetCreateForm();
      setCreateOpen(false);
      toast.success(text().createdToast);
      await startChat({ agent: result.agent });
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  async function createGroup() {
    setBusy(true);
    try {
      const result = await api.createGroup({
        name: groupName().trim() || text().groups,
        agentIds: groupMembers(),
      });
      setGroups((current) => [result.group, ...current]);
      setGroupName("");
      setGroupMembers([]);
      setGroupOpen(false);
      toast.success(text().groupCreatedToast);
      await startChat({ group: result.group });
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  // Picking a provider that needs no new key (already saved, or Gemini/Claude via Vertex, or Ollama)
  // switches the active provider right away instead of waiting for "Save".
  async function switchProvider(next: LocalProvider) {
    setProvider(next);
    setApiKey("");
    const keyless = next === "gemini" || next === "anthropic" || next === "ollama";
    if (next === settings()?.provider || !(keyless || settings()?.providerKeys[next])) return;
    setBusy(true);
    try {
      setSettings(await api.saveSettings({ provider: next }));
      toast.success(PROVIDER_LABELS[next]);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings() {
    setBusy(true);
    try {
      const next = await api.saveSettings({
        provider: provider(),
        ...(apiKey().trim()
          ? { apiKey: apiKey().trim() }
          : provider() === "ollama"
            ? { apiKey: "ollama-local", model: "qwen3.8:latest" }
            : {}),
      });
      setSettings(next);
      setApiKey("");
      setSettingsOpen(false);
      toast.success(text().keySavedToast);
      if (agents().length === 0) setCreateOpen(true);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  async function saveSearchSettings() {
    setBusy(true);
    try {
      const next = await api.saveSearchSettings({
        provider: searchProvider(),
        ...(searchKey().trim() ? { apiKey: searchKey().trim() } : {}),
        ...(searchProvider() === "searxng" ? { endpoint: searchEndpoint().trim() } : {}),
      });
      setSettings((current) =>
        current
          ? {
              ...current,
              searchProvider: next.searchProvider,
              searchKeyPresent: next.searchKeyPresent,
              searchKeyLast4: next.searchKeyLast4,
              searchEndpoint: next.searchEndpoint,
            }
          : current,
      );
      setSearchKey("");
      toast.success(text().searchSavedToast);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  async function addConnector() {
    setBusy(true);
    try {
      const result = await api.createMcpServer({
        name: mcpName().trim() || "MCP",
        url: mcpUrl().trim(),
        transport: mcpTransport(),
        authHeader: mcpHeader().trim() || "Authorization",
        ...(mcpToken().trim() ? { authToken: mcpToken().trim() } : {}),
      });
      setMcpServers((current) => [result.server, ...current]);
      setMcpName("");
      setMcpUrl("");
      setMcpToken("");
      toast.success(text().connectorAdded);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  async function addSchedule() {
    setBusy(true);
    try {
      const result = await api.createSchedule({
        name: scheduleName().trim() || undefined,
        prompt: schedulePrompt().trim(),
        hour: scheduleHour(),
        minute: scheduleMinute(),
        timezone: text().defaultTimezone,
        agentId: selectedAgent()?.id ?? selectedGroup()?.agentIds[0],
        groupId: selectedGroup()?.id,
      });
      setSchedules((current) => [result.schedule, ...current]);
      setScheduleName("");
      setSchedulePrompt("");
      toast.success(text().scheduleAdded);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  function agentById(id: string | null | undefined) {
    return agents().find((agent) => agent.id === id) ?? null;
  }

  function messageAgent(message: LocalMessage) {
    return message.role === "assistant" ? (agentById(message.agentId) ?? selectedAgent()) : null;
  }

  createEffect(
    () => messages(),
    () => {
      queueMicrotask(() => {
        if (transcript) transcript.scrollTop = transcript.scrollHeight;
      });
    },
  );

  onSettled(() => {
    void refresh().catch(report);
    const timer = setInterval(() => {
      if (tasks().some((task) => task.status === "queued" || task.status === "running")) {
        void refreshLive().catch(() => undefined);
      }
    }, 4000);
    return () => clearInterval(timer);
  });

  return (
    <div class="local-workspace">
      <aside class="local-workspace-rail">
        <div class="local-workspace-rail-head">
          <p class="local-workspace-eyebrow">{text().agents}</p>
        </div>
        <div class="local-workspace-agent-grid">
          <For each={agents()}>
            {(agent) => (
              <Button
                type="button"
                class="local-workspace-agent-tile"
                data-active={agent.id === agentId() && !groupId() ? "true" : "false"}
                onClick={() => void chooseAgent(agent).catch(report)}
              >
                <FlameAvatar look={agent.avatar} size="tile" />
                <span class="local-workspace-agent-tile-name">{agent.name}</span>
                <span class="lw-scope" data-scope={agent.scope}>
                  {agent.scope === "shared" ? text().shared : text().personal}
                </span>
              </Button>
            )}
          </For>
        </div>
        <div class="local-workspace-recent">
          <p class="local-workspace-eyebrow">{text().groups}</p>
          <div class="local-workspace-recent-list">
            <Show
              when={groups().length > 0}
              fallback={<div class="local-workspace-recent-empty">{text().emptyGroups}</div>}
            >
              <For each={groups()}>
                {(group) => (
                  <Button
                    type="button"
                    class="local-workspace-recent-item"
                    data-active={group.id === groupId() ? "true" : "false"}
                    onClick={() => void chooseGroup(group).catch(report)}
                  >
                    <span class="lw-group-stack">
                      <For each={group.agentIds.slice(0, 3)}>
                        {(id) => (
                          <Show when={agentById(id)}>{(agent) => <FlameAvatar look={agent().avatar} size="sm" />}</Show>
                        )}
                      </For>
                    </span>
                    <span class="local-workspace-recent-title">{group.name}</span>
                  </Button>
                )}
              </For>
            </Show>
          </div>
        </div>
        <div class="local-workspace-recent">
          <p class="local-workspace-eyebrow">{text().recent}</p>
          <div class="local-workspace-recent-list">
            <Show
              when={recent().length > 0}
              fallback={<div class="local-workspace-recent-empty">{text().emptyRecent}</div>}
            >
              <For each={recent()}>
                {(item) => (
                  <Button
                    type="button"
                    class="local-workspace-recent-item"
                    data-active={item.id === conversationId() ? "true" : "false"}
                    onClick={() => void openConversation(item.id).catch(report)}
                  >
                    <Show when={!item.groupId ? agentById(item.agentId) : null}>
                      {(agent) => <FlameAvatar look={agent().avatar} size="sm" />}
                    </Show>
                    <Show when={item.groupId ? groups().find((group) => group.id === item.groupId) : null}>
                      {(group) => (
                        <span class="lw-group-stack">
                          <For each={group().agentIds.slice(0, 3)}>
                            {(id) => (
                              <Show when={agentById(id)}>
                                {(agent) => <FlameAvatar look={agent().avatar} size="sm" />}
                              </Show>
                            )}
                          </For>
                        </span>
                      )}
                    </Show>
                    <span class="local-workspace-recent-title">{item.title}</span>
                  </Button>
                )}
              </For>
            </Show>
          </div>
        </div>
        <Show when={tasks().length > 0}>
          <div class="local-workspace-recent">
            <p class="local-workspace-eyebrow">{text().tasks}</p>
            <div class="local-workspace-recent-list">
              <For each={tasks()}>
                {(task) => (
                  <div class="lw-task-row" data-status={task.status}>
                    <div>
                      <p class="local-workspace-recent-title">{task.title}</p>
                      <p class="lw-note">
                        {taskLabel(task.status, text())}
                        {task.status === "running" ? ` · ${task.step}/${task.stepCap}` : ""}
                      </p>
                    </div>
                    <Show when={task.status === "queued" || task.status === "running"}>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          void api
                            .cancelTask(task.id)
                            .then((result) =>
                              setTasks((current) =>
                                current.map((item) => (item.id === result.task.id ? result.task : item)),
                              ),
                            )
                            .catch(report)
                        }
                      >
                        {text().cancelTask}
                      </Button>
                    </Show>
                  </div>
                )}
              </For>
            </div>
          </div>
        </Show>
        <div class="local-workspace-rail-actions">
          <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>
            {text().newAgent}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setGroupOpen(true)}>
            {text().newGroup}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setLibraryOpen(true)}>
            {text().library}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setScheduleOpen(true)}>
            {text().schedules}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
            {text().settings}
          </Button>
        </div>
      </aside>

      <section class="local-workspace-main">
        <header class="local-workspace-header">
          <Show when={selectedGroup()}>
            <span class="lw-group-stack">
              <For each={selectedGroup()?.agentIds ?? []}>
                {(id) => <Show when={agentById(id)}>{(agent) => <FlameAvatar look={agent().avatar} size="sm" />}</Show>}
              </For>
            </span>
          </Show>
          <Show when={!selectedGroup() && selectedAgent()}>
            {(agent) => <FlameAvatar look={agent().avatar} size="lg" />}
          </Show>
          <div>
            <h1 class="local-workspace-header-name">
              {selectedGroup()?.name ?? selectedAgent()?.name ?? text().agents}
            </h1>
            <Show when={selectedAgent() && !selectedGroup()}>
              <p class="lw-note">{selectedAgent()?.scope === "shared" ? text().shared : text().personal}</p>
            </Show>
            <Show when={!selectedGroup() && selectedAgent()}>
              {(agent) => (
                <Select<AgentProviderChoice>
                  options={AGENT_PROVIDER_CHOICES}
                  value={agent().provider ?? "default"}
                  disallowEmptySelection={true}
                  disabled={busy()}
                  onChange={(option) => {
                    if (option) void setAgentProvider(agent(), option);
                  }}
                  itemComponent={(item) => (
                    <SelectItem item={item.item}>{providerChoiceLabel(item.item.rawValue)}</SelectItem>
                  )}
                >
                  <SelectTrigger aria-label={text().agentModel}>
                    <SelectValue<AgentProviderChoice>>
                      {() => providerChoiceLabel(agent().provider ?? "default")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent class="lw-select-content" />
                </Select>
              )}
            </Show>
          </div>
          <div class="local-workspace-header-actions">
            <Show when={selectedAgent() || selectedGroup()}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const group = selectedGroup();
                  const agent = selectedAgent();
                  if (group) void startChat({ group }).catch(report);
                  else if (agent) void startChat({ agent }).catch(report);
                }}
              >
                {text().newChat}
              </Button>
            </Show>
            <Button variant="ghost" size="sm" onClick={() => void props.onLogout()}>
              {text().signOut}
            </Button>
          </div>
        </header>

        <div class="local-workspace-transcript" ref={transcript}>
          <Show
            when={messages().length > 0}
            fallback={
              <div class="local-workspace-action-card">
                <Show when={selectedGroup() ? null : selectedAgent()}>
                  {(agent) => <FlameAvatar look={agent().avatar} size="tile" />}
                </Show>
                <h2 class="local-workspace-action-title">{text().actionTitle}</h2>
                <p class="local-workspace-action-body">
                  {!settings()?.keyPresent
                    ? text().needKey
                    : !selectedAgent() && !selectedGroup()
                      ? text().needAgent
                      : text().actionBody}
                </p>
                <Show when={selectedGroup()}>
                  <p class="lw-note">{text().mentionHint}</p>
                </Show>
                <Show when={!settings()?.keyPresent}>
                  <Button onClick={() => setSettingsOpen(true)}>{text().settings}</Button>
                </Show>
                <Show when={settings()?.keyPresent && !selectedAgent() && !selectedGroup()}>
                  <Button onClick={() => setCreateOpen(true)}>{text().newAgent}</Button>
                </Show>
                <Show when={canChat()}>
                  <div class="local-workspace-suggestions">
                    <For each={text().suggestions}>
                      {(suggestion) => (
                        <Button variant="outline" size="sm" onClick={() => void send(suggestion)}>
                          {suggestion}
                        </Button>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            }
          >
            <For each={messages()}>
              {(message) => (
                <div class="local-workspace-bubble-row" data-role={message.role}>
                  <Show when={messageAgent(message)}>{(agent) => <FlameAvatar look={agent().avatar} size="sm" />}</Show>
                  <div class="local-workspace-bubble">
                    <Show when={messageAgent(message)}>{(agent) => <p class="lw-bubble-name">{agent().name}</p>}</Show>
                    <MessageContent content={message.content} />
                  </div>
                </div>
              )}
            </For>
          </Show>
        </div>
        <Show when={attachedIds().length > 0}>
          <div class="lw-attach-row">
            <For each={attachedIds()}>
              {(id) => (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setAttachedIds((current) => current.filter((item) => item !== id))}
                >
                  {files().find((file) => file.id === id)?.name ?? id}
                </Button>
              )}
            </For>
          </div>
        </Show>
        <div class="local-workspace-composer">
          <Textarea
            ref={composer}
            rows={1}
            placeholder={text().composer}
            value={draft()}
            disabled={busy() || !canChat()}
            onValueChange={setDraft}
            onInput={(event) => {
              event.currentTarget.style.height = "auto";
              event.currentTarget.style.height = `${event.currentTarget.scrollHeight}px`;
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <div class="lw-composer-actions">
            <Button variant="outline" size="sm" disabled={!canChat()} onClick={() => setLibraryOpen(true)}>
              {text().attach}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy() || !canChat() || !draft().trim()}
              onClick={() => void runBackground()}
            >
              {text().runTask}
            </Button>
            <Button disabled={busy() || !canChat() || !draft().trim()} onClick={() => void send()}>
              {text().send}
            </Button>
          </div>
        </div>
      </section>

      <Dialog.Root open={createOpen()} onOpenChange={setCreateOpen}>
        <Dialog.Portal>
          <Dialog.Overlay class="lw-overlay">
            <Dialog.Content class="lw-dialog">
              <div class="lw-dialog-head">
                <Dialog.Title>{text().createTitle}</Dialog.Title>
                <Dialog.CloseButton class="lw-dialog-close">
                  <X />
                </Dialog.CloseButton>
              </div>
              <Dialog.Description>{text().createBody}</Dialog.Description>
              <div class="lw-dialog-body">
                <div class="lw-create-preview">
                  <FlameAvatar look={encodeAgentLook(newLook())} size="lg" />
                </div>
                <Field label={text().name}>
                  <Input value={newName()} placeholder={text().namePlaceholder} onValueChange={setNewName} />
                </Field>
                <Show when={isAdmin()}>
                  <ToggleGroup
                    label={text().scope}
                    value={newScope()}
                    onChange={setNewScope}
                    items={[
                      { value: "personal", label: text().personal },
                      { value: "shared", label: text().shared },
                    ]}
                  />
                </Show>
                <ToggleGroup
                  label={text().flameStyle}
                  value={newStyle()}
                  onChange={setNewStyle}
                  items={FLAME_STYLES.map((value) => ({ value, label: FLAME_STYLE_LABELS[value][locale()] }))}
                />
                <ToggleGroup
                  label={text().flameColor}
                  value={newColor()}
                  onChange={setNewColor}
                  items={FLAME_COLORS.map((value) => ({ value, label: FLAME_COLOR_LABELS[value][locale()] }))}
                />
                <ToggleGroup
                  label={text().silhouette}
                  value={newShape()}
                  onChange={setNewShape}
                  items={FLAME_SHAPES.map((value) => ({ value, label: FLAME_SHAPE_LABELS[value][locale()] }))}
                />
                <Field label={text().instructions}>
                  <Textarea value={newInstructions()} onValueChange={setNewInstructions} rows={3} />
                </Field>
                <Field label={text().agentModel}>
                  <Select<AgentProviderChoice>
                    options={AGENT_PROVIDER_CHOICES}
                    value={newProvider()}
                    disallowEmptySelection={true}
                    onChange={(option) => {
                      if (option) setNewProvider(option);
                    }}
                    itemComponent={(item) => (
                      <SelectItem item={item.item}>{providerChoiceLabel(item.item.rawValue)}</SelectItem>
                    )}
                  >
                    <SelectTrigger aria-label={text().agentModel}>
                      <SelectValue<AgentProviderChoice>>{() => providerChoiceLabel(newProvider())}</SelectValue>
                    </SelectTrigger>
                    <SelectContent class="lw-select-content" />
                  </Select>
                </Field>
                <Show when={newProvider() !== "default"}>
                  <Field label={text().agentModelId}>
                    <Input value={newModel()} onValueChange={setNewModel} />
                  </Field>
                </Show>
                <div class="lw-dialog-actions">
                  <Button variant="outline" onClick={() => setCreateOpen(false)}>
                    {text().cancel}
                  </Button>
                  <Button disabled={busy()} onClick={() => void createAgent()}>
                    {text().create}
                  </Button>
                </div>
              </div>
            </Dialog.Content>
          </Dialog.Overlay>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={groupOpen()} onOpenChange={setGroupOpen}>
        <Dialog.Portal>
          <Dialog.Overlay class="lw-overlay">
            <Dialog.Content class="lw-dialog">
              <div class="lw-dialog-head">
                <Dialog.Title>{text().newGroup}</Dialog.Title>
                <Dialog.CloseButton class="lw-dialog-close">
                  <X />
                </Dialog.CloseButton>
              </div>
              <Dialog.Description>{text().groupBody}</Dialog.Description>
              <div class="lw-dialog-body">
                <Field label={text().groupName}>
                  <Input value={groupName()} onValueChange={setGroupName} />
                </Field>
                <p class="ui-label">{text().members}</p>
                <div class="lw-member-picks">
                  <For each={agents()}>
                    {(agent) => (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        class="lw-member-pick"
                        aria-pressed={groupMembers().includes(agent.id) ? "true" : "false"}
                        data-state={groupMembers().includes(agent.id) ? "on" : "off"}
                        onClick={() =>
                          setGroupMembers((current) =>
                            current.includes(agent.id)
                              ? current.filter((id) => id !== agent.id)
                              : [...current, agent.id],
                          )
                        }
                      >
                        <FlameAvatar look={agent.avatar} size="sm" />
                        {agent.name}
                        <span class="lw-scope" data-scope={agent.scope}>
                          {agent.scope === "shared" ? text().shared : text().personal}
                        </span>
                      </Button>
                    )}
                  </For>
                </div>
                <div class="lw-dialog-actions">
                  <Button variant="outline" onClick={() => setGroupOpen(false)}>
                    {text().cancel}
                  </Button>
                  <Button disabled={busy() || groupMembers().length < 2} onClick={() => void createGroup()}>
                    {text().create}
                  </Button>
                </div>
              </div>
            </Dialog.Content>
          </Dialog.Overlay>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={libraryOpen()} onOpenChange={setLibraryOpen}>
        <Dialog.Portal>
          <Dialog.Overlay class="lw-overlay">
            <Dialog.Content class="lw-dialog">
              <div class="lw-dialog-head">
                <Dialog.Title>{text().library}</Dialog.Title>
                <Dialog.CloseButton class="lw-dialog-close">
                  <X />
                </Dialog.CloseButton>
              </div>
              <Dialog.Description>{text().libraryBody}</Dialog.Description>
              <div class="lw-dialog-body">
                <Field label={text().folder}>
                  <Input value={fileFolder()} onValueChange={setFileFolder} />
                </Field>
                <Show when={isAdmin()}>
                  <ToggleGroup
                    label={text().scope}
                    value={fileScope()}
                    onChange={setFileScope}
                    items={[
                      { value: "personal", label: text().personal },
                      { value: "shared", label: text().shared },
                    ]}
                  />
                </Show>
                <Field label={text().name}>
                  <Input value={fileName()} onValueChange={setFileName} />
                </Field>
                <Field label={text().prompt}>
                  <Textarea value={fileContent()} onValueChange={setFileContent} rows={4} />
                </Field>
                <Button
                  variant="outline"
                  disabled={busy() || !fileName().trim() || !fileContent()}
                  onClick={() => {
                    void api
                      .uploadFile({
                        name: fileName().trim(),
                        content: fileContent(),
                        folder: fileFolder(),
                        scope: isAdmin() ? fileScope() : "personal",
                      })
                      .then((result) => {
                        setFiles((current) => [result.file, ...current]);
                        setFileName("");
                        setFileContent("");
                      })
                      .catch(report);
                  }}
                >
                  {text().upload}
                </Button>
                <div class="lw-file-list">
                  <For each={files()}>
                    {(file) => (
                      <div class="lw-file-row" data-active={attachedIds().includes(file.id) ? "true" : "false"}>
                        <Button
                          variant="ghost"
                          class="lw-file-name"
                          onClick={() =>
                            setAttachedIds((current) =>
                              current.includes(file.id)
                                ? current.filter((id) => id !== file.id)
                                : [...current, file.id],
                            )
                          }
                        >
                          {file.folder ? `${file.folder}/` : ""}
                          {file.name}
                          <span class="lw-scope" data-scope={file.scope}>
                            {file.scope === "shared" ? text().shared : text().personal}
                          </span>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void api
                              .deleteFile(file.id)
                              .then(() => setFiles((current) => current.filter((item) => item.id !== file.id)))
                              .catch(report)
                          }
                        >
                          {text().deleteFile}
                        </Button>
                      </div>
                    )}
                  </For>
                </div>
                <div class="lw-dialog-actions">
                  <Button onClick={() => setLibraryOpen(false)}>{text().attachSelected}</Button>
                </div>
              </div>
            </Dialog.Content>
          </Dialog.Overlay>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={scheduleOpen()} onOpenChange={setScheduleOpen}>
        <Dialog.Portal>
          <Dialog.Overlay class="lw-overlay">
            <Dialog.Content class="lw-dialog">
              <div class="lw-dialog-head">
                <Dialog.Title>{text().schedules}</Dialog.Title>
                <Dialog.CloseButton class="lw-dialog-close">
                  <X />
                </Dialog.CloseButton>
              </div>
              <Dialog.Description>{text().scheduleBody}</Dialog.Description>
              <div class="lw-dialog-body">
                <Field label={text().name}>
                  <Input value={scheduleName()} onValueChange={setScheduleName} />
                </Field>
                <Field label={text().prompt}>
                  <Textarea value={schedulePrompt()} onValueChange={setSchedulePrompt} rows={3} />
                </Field>
                <div class="lw-time-row">
                  <p class="ui-label">{text().dailyAt}</p>
                  <Select<number>
                    options={HOURS}
                    value={scheduleHour()}
                    disallowEmptySelection={true}
                    onChange={(option) => {
                      if (option !== null) setScheduleHour(option);
                    }}
                    itemComponent={(item) => <SelectItem item={item.item}>{pad(item.item.rawValue)}</SelectItem>}
                  >
                    <SelectTrigger aria-label={text().dailyAt}>
                      <SelectValue<number>>{() => pad(scheduleHour())}</SelectValue>
                    </SelectTrigger>
                    <SelectContent class="lw-select-content" />
                  </Select>
                  <Select<number>
                    options={MINUTES}
                    value={scheduleMinute()}
                    disallowEmptySelection={true}
                    onChange={(option) => {
                      if (option !== null) setScheduleMinute(option);
                    }}
                    itemComponent={(item) => <SelectItem item={item.item}>{pad(item.item.rawValue)}</SelectItem>}
                  >
                    <SelectTrigger aria-label={text().dailyAt}>
                      <SelectValue<number>>{() => pad(scheduleMinute())}</SelectValue>
                    </SelectTrigger>
                    <SelectContent class="lw-select-content" />
                  </Select>
                  <p class="lw-note">
                    {text().timezone}: {text().defaultTimezone}
                  </p>
                </div>
                <Button
                  disabled={busy() || !schedulePrompt().trim() || (!selectedAgent() && !selectedGroup())}
                  onClick={() => void addSchedule()}
                >
                  {text().addSchedule}
                </Button>
                <div class="lw-file-list">
                  <For each={schedules()}>
                    {(schedule) => (
                      <div class="lw-file-row">
                        <div>
                          <p class="local-workspace-recent-title">{schedule.name}</p>
                          <p class="lw-note">
                            {text().dailyAt} {pad(schedule.hour)}:{pad(schedule.minute)} {schedule.timezone}
                            {schedule.paused ? ` · ${text().pause}` : ""}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void api
                              .setSchedulePaused(schedule.id, !schedule.paused)
                              .then((result) =>
                                setSchedules((current) =>
                                  current.map((item) => (item.id === result.schedule.id ? result.schedule : item)),
                                ),
                              )
                              .catch(report)
                          }
                        >
                          {schedule.paused ? text().resume : text().pause}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void api
                              .deleteSchedule(schedule.id)
                              .then(() => setSchedules((current) => current.filter((item) => item.id !== schedule.id)))
                              .catch(report)
                          }
                        >
                          {text().deleteFile}
                        </Button>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Dialog.Content>
          </Dialog.Overlay>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={settingsOpen()} onOpenChange={setSettingsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay class="lw-overlay">
            <Dialog.Content class="lw-dialog">
              <div class="lw-dialog-head">
                <Dialog.Title>{text().settingsTitle}</Dialog.Title>
                <Dialog.CloseButton class="lw-dialog-close">
                  <X />
                </Dialog.CloseButton>
              </div>
              <Tabs.Root value={settingsTab()} onChange={setSettingsTab}>
                <Tabs.List>
                  <Tabs.Trigger value="key">{text().apiKey}</Tabs.Trigger>
                  <Tabs.Trigger value="search">{text().search}</Tabs.Trigger>
                  <Tabs.Trigger value="memories">{text().memories}</Tabs.Trigger>
                  <Tabs.Trigger value="connectors">{text().connectors}</Tabs.Trigger>
                  <Tabs.Trigger value="preferences">{text().preferences}</Tabs.Trigger>
                </Tabs.List>
                <Tabs.Content value="key">
                  <div class="lw-dialog-body">
                    <Dialog.Description>{text().settingsBody}</Dialog.Description>
                    <Field label={text().provider}>
                      <Select<LocalProvider>
                        options={PROVIDERS}
                        value={provider()}
                        disallowEmptySelection={true}
                        onChange={(option) => {
                          if (option) void switchProvider(option);
                        }}
                        itemComponent={(item) => (
                          <SelectItem item={item.item}>{PROVIDER_LABELS[item.item.rawValue]}</SelectItem>
                        )}
                      >
                        <SelectTrigger aria-label={text().provider}>
                          <SelectValue<LocalProvider>>{() => PROVIDER_LABELS[provider()]}</SelectValue>
                        </SelectTrigger>
                        <SelectContent class="lw-select-content" />
                      </Select>
                    </Field>
                    <Field label={text().apiKey}>
                      <Input
                        type="password"
                        value={apiKey()}
                        placeholder={text().keyPlaceholder}
                        onValueChange={setApiKey}
                      />
                    </Field>
                    <Show when={settings()?.keyPresent}>
                      <p class="lw-note">
                        {text().keySaved} {settings()?.keyLast4}
                      </p>
                    </Show>
                    <div class="lw-dialog-actions">
                      <Button disabled={busy()} onClick={() => void saveSettings()}>
                        {text().saveKey}
                      </Button>
                    </div>
                  </div>
                </Tabs.Content>
                <Tabs.Content value="search">
                  <div class="lw-dialog-body">
                    <Dialog.Description>{text().searchBody}</Dialog.Description>
                    <Field label={text().searchProvider}>
                      <Select<SearchProvider>
                        options={[...SEARCH_PROVIDERS]}
                        value={searchProvider()}
                        disallowEmptySelection={true}
                        onChange={(option) => {
                          if (option) setSearchProvider(option);
                        }}
                        itemComponent={(item) => (
                          <SelectItem item={item.item}>{SEARCH_LABELS[item.item.rawValue]}</SelectItem>
                        )}
                      >
                        <SelectTrigger aria-label={text().searchProvider}>
                          <SelectValue<SearchProvider>>{() => SEARCH_LABELS[searchProvider()]}</SelectValue>
                        </SelectTrigger>
                        <SelectContent class="lw-select-content" />
                      </Select>
                    </Field>
                    <Show when={searchProvider() === "searxng"}>
                      <Field label={text().searchEndpoint}>
                        <Input value={searchEndpoint()} onValueChange={setSearchEndpoint} />
                      </Field>
                    </Show>
                    <Field label={text().searchKey}>
                      <Input
                        type="password"
                        value={searchKey()}
                        placeholder={text().keyPlaceholder}
                        onValueChange={setSearchKey}
                      />
                    </Field>
                    <Show when={settings()?.searchKeyPresent}>
                      <p class="lw-note">
                        {text().searchSaved} {settings()?.searchKeyLast4}
                      </p>
                    </Show>
                    <div class="lw-dialog-actions">
                      <Button disabled={busy()} onClick={() => void saveSearchSettings()}>
                        {text().saveKey}
                      </Button>
                    </div>
                  </div>
                </Tabs.Content>
                <Tabs.Content value="memories">
                  <div class="lw-dialog-body">
                    <Dialog.Description>{text().memoriesBody}</Dialog.Description>
                    <Show when={memories().length > 0} fallback={<p class="lw-note">{text().emptyMemories}</p>}>
                      <div class="lw-file-list">
                        <For each={memories()}>
                          {(memory) => (
                            <div class="lw-file-row">
                              <Show when={agentById(memory.agentId)}>
                                {(agent) => <FlameAvatar look={agent().avatar} size="sm" />}
                              </Show>
                              <div>
                                <p class="local-workspace-recent-title">{memory.agentName ?? text().defaultName}</p>
                                <p class="lw-note">{memory.content}</p>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  void api
                                    .deleteMemory(memory.id)
                                    .then(() =>
                                      setMemories((current) => current.filter((item) => item.id !== memory.id)),
                                    )
                                    .catch(report)
                                }
                              >
                                {text().deleteMemory}
                              </Button>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>
                  </div>
                </Tabs.Content>
                <Tabs.Content value="connectors">
                  <div class="lw-dialog-body">
                    <Dialog.Description>{text().connectorBody}</Dialog.Description>
                    <Field label={text().name}>
                      <Input value={mcpName()} onValueChange={setMcpName} />
                    </Field>
                    <Field label={text().connectorUrl}>
                      <Input value={mcpUrl()} onValueChange={setMcpUrl} />
                    </Field>
                    <ToggleGroup
                      label={text().connectorTransport}
                      value={mcpTransport()}
                      onChange={setMcpTransport}
                      items={[
                        { value: "http", label: text().http },
                        { value: "sse", label: text().sse },
                      ]}
                    />
                    <Field label={text().authHeader}>
                      <Input value={mcpHeader()} onValueChange={setMcpHeader} />
                    </Field>
                    <Field label={text().authToken}>
                      <Input type="password" value={mcpToken()} onValueChange={setMcpToken} />
                    </Field>
                    <Button disabled={busy() || !mcpUrl().trim()} onClick={() => void addConnector()}>
                      {text().addConnector}
                    </Button>
                    <For each={mcpServers()}>
                      {(server) => (
                        <div class="lw-mcp-card">
                          <p class="local-workspace-recent-title">{server.name}</p>
                          <p class="lw-note">{server.url}</p>
                          <p class="lw-note">
                            {text().toolsLabel}: {server.tools.map((tool) => tool.name).join(", ") || "—"}
                          </p>
                          <p class="ui-label">{text().allowAgents}</p>
                          <div class="lw-member-picks">
                            <For each={agents()}>
                              {(agent) => (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  aria-pressed={server.agentIds.includes(agent.id) ? "true" : "false"}
                                  data-state={server.agentIds.includes(agent.id) ? "on" : "off"}
                                  onClick={() => {
                                    const next = server.agentIds.includes(agent.id)
                                      ? server.agentIds.filter((id) => id !== agent.id)
                                      : [...server.agentIds, agent.id];
                                    void api
                                      .setMcpAgents(server.id, next)
                                      .then((result) =>
                                        setMcpServers((current) =>
                                          current.map((item) => (item.id === result.server.id ? result.server : item)),
                                        ),
                                      )
                                      .catch(report);
                                  }}
                                >
                                  <FlameAvatar look={agent.avatar} size="sm" />
                                  {agent.name}
                                </Button>
                              )}
                            </For>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              void api
                                .deleteMcpServer(server.id)
                                .then(() => setMcpServers((current) => current.filter((item) => item.id !== server.id)))
                                .catch(report)
                            }
                          >
                            {text().deleteFile}
                          </Button>
                        </div>
                      )}
                    </For>
                  </div>
                </Tabs.Content>
                <Tabs.Content value="preferences">
                  <div class="lw-dialog-body">
                    <p class="lw-note">{props.accountEmail}</p>
                    <Field label={text().language}>
                      <Select<(typeof LANGUAGES)[number]["id"]>
                        options={LANGUAGES.map((item) => item.id)}
                        value={locale()}
                        disallowEmptySelection={true}
                        onChange={(option) => {
                          if (option) props.onChangeLanguage(option);
                        }}
                        itemComponent={(item) => (
                          <SelectItem item={item.item}>
                            {LANGUAGES.find((language) => language.id === item.item.rawValue)?.label}
                          </SelectItem>
                        )}
                      >
                        <SelectTrigger aria-label={text().language}>
                          <SelectValue<(typeof LANGUAGES)[number]["id"]>>
                            {() => LANGUAGES.find((item) => item.id === locale())?.label}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent class="lw-select-content" />
                      </Select>
                    </Field>
                    <div class="lw-dialog-actions">
                      <Button variant="outline" onClick={() => void props.onLogout()}>
                        {text().signOut}
                      </Button>
                    </div>
                  </div>
                </Tabs.Content>
              </Tabs.Root>
            </Dialog.Content>
          </Dialog.Overlay>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
