import { createTranslate, en } from "@openbot/i18n";

export const t = createTranslate({ source: en, locale: "en", sourceLocale: "en" });

export function providerName(id: string): string {
  if (id === "codex") return t("crewdeskWeb.provider.codex");
  if (id === "claude") return t("crewdeskWeb.provider.claude");
  if (id === "grok") return t("crewdeskWeb.provider.grok");
  if (id === "gemini") return t("crewdeskWeb.provider.gemini");
  if (id === "cursor") return t("crewdeskWeb.provider.cursor");
  return id;
}
