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
  type LocalMessage,
  type LocalProvider,
  type LocalSettings,
  LocalWorkspaceError,
} from "./local-workspace-api";
import "./local-workspace.css";

interface Copy {
  agents: string;
  recent: string;
  newAgent: string;
  newChat: string;
  settings: string;
  signOut: string;
  cancel: string;
  emptyRecent: string;
  actionTitle: string;
  actionBody: string;
  suggestions: readonly string[];
  composer: string;
  send: string;
  settingsTitle: string;
  settingsBody: string;
  preferences: string;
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
  create: string;
  createdToast: string;
  needKey: string;
  needAgent: string;
  language: string;
}

const COPY: Record<"en" | "th", Copy> = {
  en: {
    agents: "Agents",
    recent: "Recent",
    newAgent: "New agent",
    newChat: "New chat",
    settings: "Settings",
    signOut: "Sign out",
    cancel: "Cancel",
    emptyRecent: "No conversations yet",
    actionTitle: "Start a conversation",
    actionBody: "Pick an agent on the left, then ask a question. Chats use the API key saved in Settings.",
    suggestions: ["Summarize this idea", "Help me draft a reply", "Plan the next steps"],
    composer: "Message",
    send: "Send",
    settingsTitle: "Settings",
    settingsBody:
      "Choose one provider and enter its API key. The key is stored on this server only, and is never shown again in full.",
    preferences: "Preferences",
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
    create: "Create",
    createdToast: "Agent created",
    needKey: "Add an API key in Settings before you chat.",
    needAgent: "Create an agent to start chatting.",
    language: "Language",
  },
  th: {
    agents: "เอเจนต์",
    recent: "ล่าสุด",
    newAgent: "เอเจนต์ใหม่",
    newChat: "แชทใหม่",
    settings: "การตั้งค่า",
    signOut: "ออกจากระบบ",
    cancel: "ยกเลิก",
    emptyRecent: "ยังไม่มีบทสนทนา",
    actionTitle: "เริ่มบทสนทนา",
    actionBody: "เลือกเอเจนต์ทางซ้าย แล้วถามคำถาม แชทจะใช้คีย์ API ที่บันทึกในการตั้งค่า",
    suggestions: ["สรุปไอเดียนี้", "ช่วยร่างข้อความตอบ", "วางแผนขั้นตอนถัดไป"],
    composer: "ข้อความ",
    send: "ส่ง",
    settingsTitle: "การตั้งค่า",
    settingsBody: "เลือกผู้ให้บริการหนึ่งรายแล้วใส่คีย์ API คีย์ถูกเก็บที่เซิร์ฟเวอร์นี้เท่านั้น และจะไม่แสดงทั้งหมดอีก",
    preferences: "การปรับแต่ง",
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
    create: "สร้าง",
    createdToast: "สร้างเอเจนต์แล้ว",
    needKey: "เพิ่มคีย์ API ในการตั้งค่าก่อนเริ่มแชท",
    needAgent: "สร้างเอเจนต์เพื่อเริ่มแชท",
    language: "ภาษา",
  },
};

const PROVIDERS: LocalProvider[] = ["anthropic", "gemini", "openai"];
const PROVIDER_LABELS: Record<LocalProvider, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Gemini",
};
const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "th", label: "ไทย" },
] as const;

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
  const [conversations, setConversations] = createSignal<LocalConversation[]>([]);
  const [agentId, setAgentId] = createSignal<string | null>(null);
  const [conversationId, setConversationId] = createSignal<string | null>(null);
  const [messages, setMessages] = createSignal<LocalMessage[]>([]);
  const [createOpen, setCreateOpen] = createSignal(false);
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
  const newLook = () => ({ style: newStyle(), color: newColor(), shape: newShape() });
  let transcript: HTMLDivElement | undefined;
  let composer: HTMLTextAreaElement | undefined;

  const selectedAgent = () => agents().find((agent) => agent.id === agentId()) ?? null;
  const recent = () => {
    const id = agentId();
    const list = conversations();
    return id ? list.filter((item) => item.agentId === id) : list;
  };

  function report(error: unknown) {
    toast.error(error instanceof LocalWorkspaceError || error instanceof Error ? error.message : "Request failed", {
      error,
    });
  }

  async function refresh(selectAgentId?: string | null) {
    const [nextSettings, nextAgents, nextConversations] = await Promise.all([
      api.getSettings(),
      api.listAgents(),
      api.listConversations(),
    ]);
    setSettings(nextSettings);
    if (nextSettings.provider) setProvider(nextSettings.provider);
    setAgents(nextAgents.agents);
    setConversations(nextConversations.conversations);
    const preferred = selectAgentId ?? agentId();
    const nextAgent = nextAgents.agents.find((agent) => agent.id === preferred) ?? nextAgents.agents[0] ?? null;
    setAgentId(nextAgent?.id ?? null);
    if (!nextSettings.keyPresent) setSettingsOpen(true);
    else if (nextAgents.agents.length === 0) setCreateOpen(true);
    return nextAgent;
  }

  async function openConversation(id: string) {
    const result = await api.getConversation(id);
    setConversationId(result.conversation.id);
    setAgentId(result.conversation.agentId);
    setMessages(result.messages);
  }

  async function startChat(agent: LocalAgent) {
    const result = await api.createConversation(agent.id);
    setConversations((current) => [
      result.conversation,
      ...current.filter((item) => item.id !== result.conversation.id),
    ]);
    setConversationId(result.conversation.id);
    setAgentId(agent.id);
    setMessages([]);
  }

  async function chooseAgent(agent: LocalAgent) {
    setAgentId(agent.id);
    const latest = conversations().find((item) => item.agentId === agent.id);
    if (latest) await openConversation(latest.id);
    else await startChat(agent);
  }

  async function send(textValue = draft()) {
    const content = textValue.trim();
    const agent = selectedAgent();
    if (!content || !agent || busy()) return;
    setBusy(true);
    try {
      let currentId = conversationId();
      if (!currentId) {
        const created = await api.createConversation(agent.id);
        currentId = created.conversation.id;
        setConversationId(currentId);
        setConversations((current) => [created.conversation, ...current]);
      }
      setDraft("");
      const pending: LocalMessage = { id: `local-${Date.now()}`, role: "user", content, createdAt: Date.now() };
      setMessages((current) => [...current, pending]);
      const result = await api.sendMessage(currentId, content);
      setMessages((current) => {
        const withoutPending = current.filter((item) => item.id !== pending.id);
        return [...withoutPending, result.message, result.reply];
      });
      setConversations((current) => [
        result.conversation,
        ...current.filter((item) => item.id !== result.conversation.id),
      ]);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
      composer?.focus();
    }
  }

  function resetCreateForm() {
    setNewName("");
    setNewStyle(DEFAULT_AGENT_LOOK.style);
    setNewColor(DEFAULT_AGENT_LOOK.color);
    setNewShape(DEFAULT_AGENT_LOOK.shape);
    setNewInstructions("");
  }

  async function createAgent() {
    setBusy(true);
    try {
      const result = await api.createAgent({
        name: newName().trim() || text().defaultName,
        avatar: encodeAgentLook(newLook()),
        instructions: newInstructions(),
      });
      setAgents((current) => [result.agent, ...current]);
      resetCreateForm();
      setCreateOpen(false);
      toast.success(text().createdToast);
      await startChat(result.agent);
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
        ...(apiKey().trim() ? { apiKey: apiKey().trim() } : {}),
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
                data-active={agent.id === agentId() ? "true" : "false"}
                onClick={() => void chooseAgent(agent).catch(report)}
              >
                <FlameAvatar look={agent.avatar} size="tile" />
                <span class="local-workspace-agent-tile-name">{agent.name}</span>
              </Button>
            )}
          </For>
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
                    <Show when={agents().find((agent) => agent.id === item.agentId)}>
                      {(agent) => <FlameAvatar look={agent().avatar} size="sm" />}
                    </Show>
                    <span class="local-workspace-recent-title">{item.title}</span>
                  </Button>
                )}
              </For>
            </Show>
          </div>
        </div>
        <div class="local-workspace-rail-actions">
          <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>
            {text().newAgent}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
            {text().settings}
          </Button>
        </div>
      </aside>

      <section class="local-workspace-main">
        <header class="local-workspace-header">
          <Show when={selectedAgent()}>{(agent) => <FlameAvatar look={agent().avatar} size="lg" />}</Show>
          <h1 class="local-workspace-header-name">{selectedAgent()?.name ?? text().agents}</h1>
          <div class="local-workspace-header-actions">
            <Show when={selectedAgent()}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const agent = selectedAgent();
                  if (agent) void startChat(agent).catch(report);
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
                <Show when={selectedAgent()}>{(agent) => <FlameAvatar look={agent().avatar} size="tile" />}</Show>
                <h2 class="local-workspace-action-title">{text().actionTitle}</h2>
                <p class="local-workspace-action-body">
                  {!settings()?.keyPresent ? text().needKey : !selectedAgent() ? text().needAgent : text().actionBody}
                </p>
                <Show when={!settings()?.keyPresent}>
                  <Button onClick={() => setSettingsOpen(true)}>{text().settings}</Button>
                </Show>
                <Show when={settings()?.keyPresent && !selectedAgent()}>
                  <Button onClick={() => setCreateOpen(true)}>{text().newAgent}</Button>
                </Show>
                <Show when={settings()?.keyPresent && selectedAgent()}>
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
                  <Show when={message.role === "assistant" && selectedAgent()}>
                    {(agent) => <FlameAvatar look={agent().avatar} size="sm" />}
                  </Show>
                  <div class="local-workspace-bubble">{message.content}</div>
                </div>
              )}
            </For>
          </Show>
        </div>
        <div class="local-workspace-composer">
          <Textarea
            ref={composer}
            rows={1}
            placeholder={text().composer}
            value={draft()}
            disabled={busy() || !settings()?.keyPresent || !selectedAgent()}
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
          <Button
            size="icon"
            aria-label={text().send}
            disabled={busy() || !draft().trim() || !settings()?.keyPresent || !selectedAgent()}
            onClick={() => void send()}
          >
            ↑
          </Button>
        </div>
      </section>

      <Dialog.Root
        open={createOpen()}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) resetCreateForm();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay class="lw-overlay">
            <Dialog.Content class="lw-dialog" aria-labelledby="lw-create-title">
              <div class="lw-dialog-header">
                <div>
                  <Dialog.Title id="lw-create-title" class="lw-dialog-title">
                    {text().createTitle}
                  </Dialog.Title>
                  <Dialog.Description class="lw-dialog-description">{text().createBody}</Dialog.Description>
                </div>
                <Dialog.CloseButton class="lw-dialog-close" aria-label={text().cancel}>
                  <X />
                </Dialog.CloseButton>
              </div>
              <div class="lw-dialog-form">
                <div class="lw-avatar-preview">
                  <FlameAvatar look={newLook()} size="tile" />
                </div>
                <ToggleGroup
                  label={text().flameStyle}
                  value={newStyle()}
                  onChange={setNewStyle}
                  items={FLAME_STYLES.map((style) => ({ value: style, label: FLAME_STYLE_LABELS[style][locale()] }))}
                />
                <ToggleGroup
                  label={text().flameColor}
                  value={newColor()}
                  onChange={setNewColor}
                  items={FLAME_COLORS.map((color) => ({
                    value: color,
                    label: FLAME_COLOR_LABELS[color][locale()],
                    leading: <span class={`lw-color-swatch lw-swatch-${color}`} />,
                  }))}
                />
                <ToggleGroup
                  label={text().silhouette}
                  value={newShape()}
                  onChange={setNewShape}
                  items={FLAME_SHAPES.map((shape) => ({
                    value: shape,
                    label: FLAME_SHAPE_LABELS[shape][locale()],
                    leading: <FlameAvatar look={{ style: newStyle(), color: newColor(), shape }} size="sm" />,
                  }))}
                />
                <Field label={text().name}>
                  <Input value={newName()} onValueChange={setNewName} placeholder={text().namePlaceholder} />
                </Field>
                <Field label={text().instructions}>
                  <Textarea rows={3} value={newInstructions()} onValueChange={setNewInstructions} />
                </Field>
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

      <Dialog.Root open={settingsOpen()} onOpenChange={setSettingsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay class="lw-overlay">
            <Dialog.Content class="lw-dialog lw-dialog-wide" aria-labelledby="lw-settings-title">
              <div class="lw-dialog-header">
                <div>
                  <Dialog.Title id="lw-settings-title" class="lw-dialog-title">
                    {text().settingsTitle}
                  </Dialog.Title>
                  <Dialog.Description class="lw-dialog-description">{text().settingsBody}</Dialog.Description>
                </div>
                <Dialog.CloseButton class="lw-dialog-close" aria-label={text().cancel}>
                  <X />
                </Dialog.CloseButton>
              </div>
              <Tabs.Root class="lw-settings-tabs" value={settingsTab()} onChange={setSettingsTab}>
                <Tabs.List class="lw-tab-list">
                  <Tabs.Trigger class="lw-tab" value="key">
                    {text().apiKey}
                  </Tabs.Trigger>
                  <Tabs.Trigger class="lw-tab" value="prefs">
                    {text().preferences}
                  </Tabs.Trigger>
                </Tabs.List>
                <Tabs.Content value="key">
                  <div class="lw-dialog-form">
                    <Field label={text().provider}>
                      <Select<LocalProvider>
                        options={PROVIDERS}
                        value={provider()}
                        disallowEmptySelection={true}
                        onChange={(option) => {
                          if (option) setProvider(option);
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
                        autocomplete="off"
                        value={apiKey()}
                        placeholder={text().keyPlaceholder}
                        onValueChange={setApiKey}
                      />
                    </Field>
                    <Show when={settings()?.keyPresent && settings()?.keyLast4}>
                      {(last4) => (
                        <p class="lw-note">
                          {text().keySaved} {last4()}
                        </p>
                      )}
                    </Show>
                    <div class="lw-dialog-actions">
                      <Button variant="outline" onClick={() => setSettingsOpen(false)}>
                        {text().cancel}
                      </Button>
                      <Button disabled={busy()} onClick={() => void saveSettings()}>
                        {text().saveKey}
                      </Button>
                    </div>
                  </div>
                </Tabs.Content>
                <Tabs.Content value="prefs">
                  <div class="lw-dialog-form">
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
