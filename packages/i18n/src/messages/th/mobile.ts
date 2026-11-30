import type { PartialTranslation } from "../../message";
import type { AppMobileMessages } from "../en/mobile";
import { messages as mobileApp } from "./mobile/app";
import { messages as mobileAuth } from "./mobile/auth";
import { messages as mobileOnboarding } from "./mobile/onboarding";
import { shared } from "./shared";
import { source } from "./source";

export const thMobile = {
  ...shared,
  ...source,
  ...mobileApp,
  ...mobileAuth,
  ...mobileOnboarding,
} as const satisfies PartialTranslation<AppMobileMessages>;
