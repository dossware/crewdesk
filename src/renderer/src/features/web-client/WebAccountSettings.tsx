import { type AppAppearance, isAppAppearance } from "@openbot/contracts/app-appearance";
import type { AppLanguage } from "@openbot/contracts/app-language";
import type { AvatarColor, CentralAuthUser } from "@openbot/contracts/ipc";
import type { AppTextKey } from "@openbot/i18n";
import {
  Button,
  CreditCard,
  Gift,
  Input,
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
  Keyboard,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsSection,
  SlidersHorizontal,
  SwitchField,
  Tabs,
  toast,
  UserRound,
} from "@openbot/ui";
import { documentColorScheme } from "@openbot/ui/document-color-scheme";
import { ReferralPanel } from "@openbot/ui/features/referral/ReferralPanel";
import { createReferralStore, type ReferralCalls } from "@openbot/ui/features/referral/referral-store";
import { AppearanceSelect } from "@openbot/ui/features/settings/AppearanceSelect";
import { ACTION_SOUND_CHOICES, TASK_SOUND_CHOICES } from "@openbot/ui/features/settings/app-settings";
import { ChatBackgroundSetting } from "@openbot/ui/features/settings/ChatBackgroundSetting";
import { ChatBubbleStyleSelect } from "@openbot/ui/features/settings/ChatBubbleStyleSelect";
import { OwnChatColorTrigger } from "@openbot/ui/features/settings/ChatColorSetting";
import { LanguageSelect } from "@openbot/ui/features/settings/LanguageSelect";
import { NotificationMatrix, NotificationScopeTitle } from "@openbot/ui/features/settings/NotificationMatrix";
import { SendShortcutSelect } from "@openbot/ui/features/settings/SendShortcutSelect";
import { SettingsDialogShell, type SettingsPagePlacement } from "@openbot/ui/features/settings/SettingsDialogShell";
import { SettingsProfileTab } from "@openbot/ui/features/settings/SettingsProfileTab";
import { SidebarChatOrderSelect } from "@openbot/ui/features/settings/SidebarChatOrderSelect";
import { SoundChoiceSelect } from "@openbot/ui/features/settings/SoundChoiceSelect";
import { createSettingsProfileStore } from "@openbot/ui/features/settings/stores/profile-store";
import { TalkKeyRecorder } from "@openbot/ui/features/settings/TalkKeyRecorder";
import { useText } from "@openbot/ui/text";
import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { readActionSoundChoice, setActionSoundChoice } from "../../action-sounds";
import { setShowAgentSteps, useShowAgentSteps } from "../../agent-steps-preference";
import { setChatBubbleStyle, useChatBubbleStyle } from "../../chat-bubble-style-preference";
import { setCompactMessageActions, useCompactMessageActions } from "../../compact-message-actions-preference";
import { playSoundChoice, readTaskSound, setTaskSound } from "../../completion-sound";
import { webReportsEnabled } from "../../error-reports";
import { useLayout } from "../../layout";
import { currentDevicePlatform, setSendShortcutMode, useSendShortcutMode } from "../../send-shortcut-preference";
import { setVoiceTalkKey, useVoiceTalkKey } from "../conversation/voice-talk-key";
import { SEARCH_PROVIDERS, type SearchProvider } from "../local-workspace/local-workspace-api";
import { ChatBackdropSetting } from "../settings/ChatBackdropSetting";
import { type LiveVoiceAccountChoice, LiveVoiceAccountRow } from "../settings/LiveVoiceAccountRow";
import { MotionSwitches } from "../settings/MotionSwitches";
import { SettingsKeyboardTab } from "../settings/SettingsKeyboardTab";
import type { WebAccountCalls } from "./web-account";
import { sendWebAnalyticsChoice, setWebAnalyticsEnabled } from "./web-analytics";
import { setWebChatBackground, useWebChatBackground } from "./web-chat-background";
import { setWebLiveVoice, useWebLiveVoice } from "./web-live-voice";
import type { WebNotificationSettings } from "./web-notification-settings";

const TABS = ["profile", "preferences", "keyboard", "referral"] as const;
type WebAccountSettingsTab = (typeof TABS)[number];

const TAB_ITEMS = {
  profile: {
    titleKey: "settings.tab.profile.title",
    descriptionKey: "settings.tab.profile.description",
    icon: UserRound,
  },
  preferences: {
    titleKey: "webClient.settings.preferences.title",
    descriptionKey: "webClient.settings.preferences.description",
    icon: SlidersHorizontal,
  },
  keyboard: {
    titleKey: "settings.tab.keyboard.title",
    descriptionKey: "settings.tab.keyboard.description",
    icon: Keyboard,
  },
  referral: {
    titleKey: "settings.tab.referral.title",
    descriptionKey: "settings.tab.referral.description",
    icon: Gift,
  },
} as const satisfies Record<
  WebAccountSettingsTab,
  { titleKey: AppTextKey; descriptionKey: AppTextKey; icon: typeof UserRound }
>;

const SEARCH_PROVIDER_LABELS = { brave: "Brave", tavily: "Tavily", searxng: "SearXNG" } as const;
const SEARCH_ENDPOINT_PLACEHOLDER = "https://searx.example";

function searchSettingsCopy(language: AppLanguage): {
  title: string;
  provider: string;
  providerBody: string;
  key: string;
  saved: (last4: string) => string;
  keyOptional: string;
  endpoint: string;
  endpointBody: string;
  save: string;
  savedToast: string;
} {
  if (language === "th") {
    return {
      title: "ค้นหาเว็บ",
      provider: "ผู้ให้บริการค้นหา",
      providerBody: "คีย์ถูกเข้ารหัสและจะไม่แสดงอีก ใช้สำหรับเครื่องมือค้นหาของเอเจนต์",
      key: "คีย์ API สำหรับค้นหา",
      saved: (last4) => `บันทึกแล้ว ลงท้ายด้วย ${last4}`,
      keyOptional: "ไม่จำเป็นสำหรับ SearXNG สาธารณะ",
      endpoint: "ที่อยู่ SearXNG",
      endpointBody: "ที่อยู่สาธารณะของอินสแตนซ์ SearXNG",
      save: "บันทึกการค้นหา",
      savedToast: "บันทึกการค้นหาแล้ว",
    };
  }
  return {
    title: "Web search",
    provider: "Search provider",
    providerBody: "The key is encrypted and never shown again. Agents use it for web_search.",
    key: "Search API key",
    saved: (last4) => `Saved, ending in ${last4}`,
    keyOptional: "Optional for a public SearXNG instance.",
    endpoint: "SearXNG URL",
    endpointBody: "Public URL of the SearXNG instance.",
    save: "Save search",
    savedToast: "Search settings saved",
  };
}

export interface WebSearchSettingsCalls {
  load: () => Promise<{
    searchProvider: SearchProvider | null;
    searchKeyPresent: boolean;
    searchKeyLast4: string | null;
    searchEndpoint: string | null;
  }>;
  save: (input: { provider: SearchProvider; apiKey?: string; endpoint?: string }) => Promise<{
    searchProvider: SearchProvider | null;
    searchKeyPresent: boolean;
    searchKeyLast4: string | null;
    searchEndpoint: string | null;
  }>;
}

export interface WebAccountSettingsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  page: SettingsPagePlacement | undefined;
  account: CentralAuthUser;
  calls: WebAccountCalls;
  liveVoiceAccount?: LiveVoiceAccountChoice | undefined;
  language: AppLanguage;
  onChangeLanguage: (language: AppLanguage) => void;
  languages?: readonly AppLanguage[] | undefined;
  appearance: AppAppearance;
  onChangeAppearance: (appearance: AppAppearance) => void;
  onOpenBilling?: () => void;
  referral: ReferralCalls;
  hideReferral?: boolean | undefined;
  search?: WebSearchSettingsCalls | undefined;
  onSignOut: () => Promise<void>;
  notifications: WebNotificationSettings;
  notificationFocusRequest?: { serverId: string; nonce: number } | null | undefined;
  keyboardFocusRequest?: number | null | undefined;
}

export default function WebAccountSettings(props: WebAccountSettingsProps) {
  const [reportsEnabled, setReportsEnabled] = createSignal(webReportsEnabled());
  const { t, errorMessage } = useText();
  const saveChatColor = (color: AvatarColor | null) =>
    void props.calls
      .setChatColor(color)
      .catch((error: unknown) => toast.error(errorMessage(error, t("settings.preferences.saveFailed")), { error }));
  const [activeTab, setActiveTab] = createSignal<WebAccountSettingsTab>("profile");
  const [taskSound, setTaskSoundChoice] = createSignal(readTaskSound());
  const sendShortcutMode = useSendShortcutMode();
  const layout = useLayout();
  const showAgentSteps = useShowAgentSteps();
  const compactMessageActions = useCompactMessageActions();
  const bubbleStyle = useChatBubbleStyle();
  const chatBackground = useWebChatBackground();
  const webLiveVoice = useWebLiveVoice();
  const talkKey = useVoiceTalkKey();
  const [soundChoice, setSoundChoice] = createSignal(readActionSoundChoice());
  const [searchProvider, setSearchProvider] = createSignal<SearchProvider>("brave");
  const [searchKey, setSearchKey] = createSignal("");
  const [searchEndpoint, setSearchEndpoint] = createSignal("");
  const [searchKeyLast4, setSearchKeyLast4] = createSignal<string | null>(null);
  const [searchSaving, setSearchSaving] = createSignal(false);
  const readSoundSettings = () => {
    setTaskSoundChoice(readTaskSound());
    setSoundChoice(readActionSoundChoice());
  };
  window.addEventListener("storage", readSoundSettings);
  onCleanup(() => window.removeEventListener("storage", readSoundSettings));
  createEffect(
    () => (props.open && props.search ? props.search : null),
    (search) => {
      if (!search) return;
      void search
        .load()
        .then((settings) => {
          if (settings.searchProvider) setSearchProvider(settings.searchProvider);
          if (settings.searchEndpoint) setSearchEndpoint(settings.searchEndpoint);
          setSearchKeyLast4(settings.searchKeyLast4);
        })
        .catch(() => undefined);
    },
  );
  let modalElement: HTMLElement | undefined;

  const profile = createSettingsProfileStore(
    {
      get open() {
        return props.open;
      },
      get account() {
        return props.account;
      },
      onUpdateAccountName: (name) => props.calls.updateName(name),
      onUpdateAccountAvatar: (image) => props.calls.updateAvatar(image),
      onListAccountSessions: () => props.calls.listSessions(),
      onRevokeAccountSession: (sessionId) => props.calls.revokeSession(sessionId),
    },
    () => activeTab() === "profile",
  );
  const referral = createReferralStore(
    () => props.referral,
    () => Boolean(props.referral) && !props.hideReferral && props.open && activeTab() === "referral",
  );
  const navItem = () => TAB_ITEMS[activeTab()];
  createEffect(
    () => (props.open ? props.notificationFocusRequest : null),
    (request) => {
      if (request) setActiveTab("preferences");
    },
  );
  createEffect(
    () => (props.open ? props.keyboardFocusRequest : null),
    (request) => {
      if (request) setActiveTab("keyboard");
    },
  );

  return (
    <Tabs.Root
      value={activeTab()}
      onChange={(value: string) => {
        const tab = TABS.find((candidate) => candidate === value);
        if (tab) setActiveTab(tab);
      }}
      orientation="vertical"
      activationMode="automatic"
      class="settings-modal-tabs-root"
    >
      <SettingsDialogShell
        class="app-settings-modal-shell"
        open={props.open}
        page={props.page}
        title={t(navItem().titleKey)}
        description={t(navItem().descriptionKey)}
        contentKey={activeTab()}
        onContentElement={(element) => (modalElement = element)}
        sidebar={
          <>
            <Tabs.List class="settings-modal-nav" aria-label={t("settings.sections.label")}>
              {(props.hideReferral ? TABS.filter((tab) => tab !== "referral") : TABS).map((tab) => {
                const item = TAB_ITEMS[tab];
                const NavIcon = item.icon;
                return (
                  <Tabs.Trigger
                    class="settings-modal-nav-item"
                    value={tab}
                    aria-current={activeTab() === tab ? "page" : undefined}
                  >
                    <NavIcon aria-hidden="true" />
                    <span>{t(item.titleKey)}</span>
                  </Tabs.Trigger>
                );
              })}
            </Tabs.List>
            <Show when={props.onOpenBilling}>
              {(openBilling) => (
                <div class="settings-modal-nav">
                  <Button
                    variant="ghost"
                    type="button"
                    class="settings-modal-nav-item"
                    onClick={() => {
                      props.onOpenChange(false);
                      openBilling()();
                    }}
                  >
                    <CreditCard aria-hidden="true" />
                    <span>{t("account.menu.billing")}</span>
                  </Button>
                </div>
              )}
            </Show>
          </>
        }
      >
        <Tabs.Content value="profile" class="settings-modal-tab-panel profile-panel" data-tab="profile">
          <SettingsProfileTab
            store={profile}
            account={props.account}
            canListSessions
            canRevokeSession
            onSignOut={props.onSignOut}
          />
        </Tabs.Content>

        <Tabs.Content value="keyboard" class="settings-modal-tab-panel" data-tab="keyboard">
          <SettingsKeyboardTab />
        </Tabs.Content>

        <Show when={!props.hideReferral}>
          <Tabs.Content value="referral" class="settings-modal-tab-panel" data-tab="referral">
            <ReferralPanel store={referral} available />
          </Tabs.Content>
        </Show>

        <Tabs.Content value="preferences" class="settings-modal-tab-panel" data-tab="preferences">
          <SettingsSection title={t("settings.appBehavior.title")}>
            <ItemGroup class="settings-modal-card">
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.sendShortcut.title")}</ItemTitle>
                  <ItemDescription>{t("settings.sendShortcut.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <SendShortcutSelect
                    value={sendShortcutMode()}
                    onChange={(mode) => setSendShortcutMode(mode)}
                    devicePlatform={currentDevicePlatform()}
                    {...(modalElement ? { mount: modalElement } : {})}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("sidebar.order.title")}</ItemTitle>
                  <ItemDescription>{t("settings.chatOrder.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <SidebarChatOrderSelect
                    value={layout.sidebarChatOrder()}
                    onChange={layout.setSidebarChatOrder}
                    {...(modalElement ? { mount: modalElement } : {})}
                  />
                </ItemActions>
              </Item>
              <SwitchField
                checked={showAgentSteps()}
                onChange={(checked) => setShowAgentSteps(checked)}
                label={t("settings.showAgentSteps.title")}
                description={t("settings.showAgentSteps.description")}
              />
              <SwitchField
                checked={compactMessageActions()}
                onChange={(checked) => setCompactMessageActions(checked)}
                label={t("settings.compactMessageActions.title")}
                description={t("settings.compactMessageActions.description")}
              />
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.language.title")}</ItemTitle>
                  <ItemDescription>{t("settings.language.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <LanguageSelect
                    languages={props.languages}
                    value={props.language}
                    onChange={props.onChangeLanguage}
                    {...(modalElement ? { mount: modalElement } : {})}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.appearance.theme.title")}</ItemTitle>
                  <ItemDescription>{t("settings.appearance.theme.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <AppearanceSelect
                    value={props.appearance}
                    onChange={(value) => {
                      if (isAppAppearance(value)) props.onChangeAppearance(value);
                    }}
                    {...(modalElement ? { mount: modalElement } : {})}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.chatColor.title")}</ItemTitle>
                  <ItemDescription>{t("settings.chatColor.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <OwnChatColorTrigger value={props.account.chatColor ?? null} onChange={saveChatColor} />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.bubbleStyle.title")}</ItemTitle>
                  <ItemDescription>{t("settings.bubbleStyle.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ChatBubbleStyleSelect
                    value={bubbleStyle()}
                    onChange={setChatBubbleStyle}
                    {...(modalElement ? { mount: modalElement } : {})}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.chatBackground.title")}</ItemTitle>
                  <ItemDescription>{t("settings.chatBackground.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ChatBackgroundSetting
                    scheme={documentColorScheme()}
                    light={chatBackground().chatBackgroundLight}
                    dark={chatBackground().chatBackgroundDark}
                    onChange={setWebChatBackground}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.chatBackdrop.title")}</ItemTitle>
                  <ItemDescription>{t("settings.chatBackdrop.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <ChatBackdropSetting {...(modalElement ? { mount: modalElement } : {})} />
                </ItemActions>
              </Item>
              <MotionSwitches />
            </ItemGroup>
          </SettingsSection>
          <SettingsSection title={t("settings.voice.talk.section")}>
            <ItemGroup class="settings-modal-card">
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.voice.talkKey.title")}</ItemTitle>
                  <ItemDescription>{t("settings.voice.talkKey.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <TalkKeyRecorder binding={talkKey()} onChange={(key) => setVoiceTalkKey(key, talkKey().platform)} />
                </ItemActions>
              </Item>
            </ItemGroup>
          </SettingsSection>
          <SettingsSection title={t("settings.voice.live.section")}>
            <ItemGroup class="settings-modal-card">
              <SwitchField
                checked={webLiveVoice()}
                onChange={(checked) => setWebLiveVoice(checked)}
                label={t("settings.voice.speech.codexLive.title")}
                description={t("settings.voice.speech.codexLive.serverDescription")}
              />
              <Show when={props.liveVoiceAccount}>
                {(choice) => (
                  <LiveVoiceAccountRow choice={choice()} disabled={!webLiveVoice()} selectMount={modalElement} />
                )}
              </Show>
            </ItemGroup>
          </SettingsSection>
          <SettingsSection title={t("settings.analytics.title")}>
            <ItemGroup class="settings-modal-card">
              <SwitchField
                checked={reportsEnabled()}
                onChange={(value) => {
                  setReportsEnabled(setWebAnalyticsEnabled(value));
                  sendWebAnalyticsChoice(props.calls)
                    .then(() => setReportsEnabled(webReportsEnabled()))
                    .catch(() => undefined);
                }}
                label={t("settings.analytics.title")}
                description={t("settings.analytics.webDescription")}
              />
            </ItemGroup>
          </SettingsSection>
          <SettingsSection
            title={
              <NotificationScopeTitle
                title={t("settings.notifications.whatYouHear")}
                scope="settings.notifications.allDevices"
              />
            }
          >
            <NotificationMatrix
              servers={props.notifications.matrixServers()}
              device="browser"
              onSetServerLevel={props.notifications.setServerLevel}
              onSetAgentLevel={props.notifications.setAgentLevel}
              onMute={props.notifications.mute}
              onUnmute={props.notifications.unmute}
              onRetry={props.notifications.retry}
              focusRequest={props.open ? props.notificationFocusRequest : null}
              menuMount={modalElement}
            />
          </SettingsSection>
          <SettingsSection title={t("settings.notifications.thisBrowser")}>
            <ItemGroup class="settings-modal-card">
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.taskSound.title")}</ItemTitle>
                  <ItemDescription>{t("settings.taskSound.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <SoundChoiceSelect
                    label={t("settings.taskSound.title")}
                    choices={TASK_SOUND_CHOICES}
                    value={taskSound()}
                    onChange={(value) => {
                      setTaskSoundChoice(value);
                      setTaskSound(value);
                      playSoundChoice(value);
                    }}
                    onPreview={playSoundChoice}
                    mount={modalElement}
                  />
                </ItemActions>
              </Item>
              <Item class="settings-modal-row">
                <ItemContent>
                  <ItemTitle>{t("settings.soundFeedback.title")}</ItemTitle>
                  <ItemDescription>{t("settings.soundFeedback.description")}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <SoundChoiceSelect
                    label={t("settings.soundFeedback.title")}
                    choices={ACTION_SOUND_CHOICES}
                    value={soundChoice()}
                    onChange={(value) => {
                      setSoundChoice(value);
                      setActionSoundChoice(value);
                    }}
                    onPreview={playSoundChoice}
                    mount={modalElement}
                  />
                </ItemActions>
              </Item>
            </ItemGroup>
          </SettingsSection>

          <Show when={props.search}>
            {(search) => {
              const copy = () => searchSettingsCopy(props.language);
              return (
                <SettingsSection title={copy().title}>
                  <ItemGroup class="settings-modal-card">
                    <Item class="settings-modal-row">
                      <ItemContent>
                        <ItemTitle>{copy().provider}</ItemTitle>
                        <ItemDescription>{copy().providerBody}</ItemDescription>
                      </ItemContent>
                      <ItemActions>
                        <Select<{ id: SearchProvider; label: string }>
                          class="settings-modal-select"
                          options={SEARCH_PROVIDERS.map((id) => ({
                            id,
                            label: SEARCH_PROVIDER_LABELS[id],
                          }))}
                          optionValue="id"
                          optionTextValue={(option) => option.label}
                          value={{ id: searchProvider(), label: SEARCH_PROVIDER_LABELS[searchProvider()] }}
                          onChange={(option) => option && setSearchProvider(option.id)}
                          placement="bottom-end"
                          itemComponent={(itemProps) => (
                            <SelectItem item={itemProps.item}>{itemProps.item.rawValue.label}</SelectItem>
                          )}
                        >
                          <SelectTrigger size="sm" aria-label={copy().provider}>
                            <SelectValue<{ id: SearchProvider; label: string }>>
                              {(state) => state.selectedOption().label}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent mount={modalElement} />
                        </Select>
                      </ItemActions>
                    </Item>
                    <Item class="settings-modal-row">
                      <ItemContent>
                        <ItemTitle>{copy().key}</ItemTitle>
                        <ItemDescription>
                          {searchKeyLast4() ? copy().saved(searchKeyLast4() ?? "") : copy().keyOptional}
                        </ItemDescription>
                      </ItemContent>
                      <ItemActions>
                        <Input
                          type="password"
                          autocomplete="off"
                          value={searchKey()}
                          onInput={(event) => setSearchKey(event.currentTarget.value)}
                        />
                      </ItemActions>
                    </Item>
                    <Show when={searchProvider() === "searxng"}>
                      <Item class="settings-modal-row">
                        <ItemContent>
                          <ItemTitle>{copy().endpoint}</ItemTitle>
                          <ItemDescription>{copy().endpointBody}</ItemDescription>
                        </ItemContent>
                        <ItemActions>
                          <Input
                            type="url"
                            value={searchEndpoint()}
                            placeholder={SEARCH_ENDPOINT_PLACEHOLDER}
                            onInput={(event) => setSearchEndpoint(event.currentTarget.value)}
                          />
                        </ItemActions>
                      </Item>
                    </Show>
                    <Item class="settings-modal-row">
                      <ItemActions>
                        <Button
                          type="button"
                          disabled={searchSaving()}
                          onClick={() => {
                            setSearchSaving(true);
                            void search()
                              .save({
                                provider: searchProvider(),
                                ...(searchKey().trim() ? { apiKey: searchKey().trim() } : {}),
                                ...(searchProvider() === "searxng" ? { endpoint: searchEndpoint().trim() } : {}),
                              })
                              .then((settings) => {
                                setSearchKey("");
                                setSearchKeyLast4(settings.searchKeyLast4);
                                toast.success(copy().savedToast);
                              })
                              .catch((error: unknown) => {
                                toast.error(
                                  error instanceof Error ? error.message : "Could not save search settings.",
                                  {
                                    error,
                                  },
                                );
                              })
                              .finally(() => setSearchSaving(false));
                          }}
                        >
                          {copy().save}
                        </Button>
                      </ItemActions>
                    </Item>
                  </ItemGroup>
                </SettingsSection>
              );
            }}
          </Show>
        </Tabs.Content>
      </SettingsDialogShell>
    </Tabs.Root>
  );
}
