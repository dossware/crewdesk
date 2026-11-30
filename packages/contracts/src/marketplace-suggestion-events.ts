import type { ConversationMessage } from "./ipc-conversation-messages";
import { isPluginSlug } from "./plugin-links";

export const MARKETPLACE_SUGGESTION_ITEM_TYPE_PREFIX = "marketplace-suggestion:";

export const CONNECTOR_IDS = [
  "slack",
  "discord",
  "telegram",
  "whatsapp",
  "github",
  "onepassword",
  "bitwarden",
  "protonpass",
] as const;

export type ConnectorId = (typeof CONNECTOR_IDS)[number];

export interface MarketplaceSuggestionEvent {
  appId: string;
}

export function marketplaceSuggestionItemType(event: MarketplaceSuggestionEvent): string {
  if (!isPluginSlug(event.appId)) throw new Error("A valid Marketplace app id is required.");
  return `${MARKETPLACE_SUGGESTION_ITEM_TYPE_PREFIX}${event.appId}`;
}

export function marketplaceSuggestionEvent(message: ConversationMessage): MarketplaceSuggestionEvent | null {
  if (message.author !== "system" || message.source !== "system" || message.status !== "completed") return null;
  if (!message.itemType?.startsWith(MARKETPLACE_SUGGESTION_ITEM_TYPE_PREFIX)) return null;
  const appId = message.itemType.slice(MARKETPLACE_SUGGESTION_ITEM_TYPE_PREFIX.length);
  return isPluginSlug(appId) ? { appId } : null;
}

/** Connectors shown in the UI. Re-enable by adding ids from CONNECTOR_IDS. */
export const ENABLED_CONNECTORS: readonly ConnectorId[] = [];

export function isEnabledConnector(id: string): boolean {
  return ENABLED_CONNECTORS.some((enabled) => enabled === id);
}

export const OPTIONAL_FEATURES = ["marketplace", "custom-providers"] as const;
export type OptionalFeatureId = (typeof OPTIONAL_FEATURES)[number];

/** User-visible optional integrations. Add ids from OPTIONAL_FEATURES to re-enable. */
export const ENABLED_OPTIONAL_FEATURES: readonly OptionalFeatureId[] = [];

export function isEnabledOptionalFeature(id: OptionalFeatureId): boolean {
  return ENABLED_OPTIONAL_FEATURES.some((enabled) => enabled === id);
}

export const ENABLED_MARKETPLACE = isEnabledOptionalFeature("marketplace");
export const ENABLED_CUSTOM_PROVIDERS = isEnabledOptionalFeature("custom-providers");
