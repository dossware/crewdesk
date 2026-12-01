import type { PartialTranslation } from "../../message";
import type { AppMessages } from "../en/index";
import { messages as account } from "./account";
import { messages as agent } from "./agent";
import { messages as app } from "./app";
import { messages as onboarding } from "./onboarding";
import { messages as server } from "./server";
import { shared } from "./shared";
import { messages as sidebar } from "./sidebar";
import { source } from "./source";
import { messages as startup } from "./startup";
import { messages as webClient } from "./webClient";
import { messages as window } from "./window";

export const th = {
  ...shared,
  ...source,
  ...startup,
  ...window,
  ...app,
  ...webClient,
  ...account,
  ...agent,
  ...onboarding,
  ...sidebar,
  ...server,
} as const satisfies PartialTranslation<AppMessages>;
