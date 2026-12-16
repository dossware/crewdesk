import type { PartialTranslation } from "../../message";
import type { AppMessages } from "../en/index";
import { messages as account } from "./account";
import { messages as agent } from "./agent";
import { messages as agentSettings } from "./agentSettings";
import { messages as app } from "./app";
import { messages as attachment } from "./attachment";
import { messages as channel } from "./channel";
import { messages as chat } from "./chat";
import { messages as composer } from "./composer";
import { messages as conversation } from "./conversation";
import { messages as crewdeskWeb } from "./crewdeskWeb";
import { messages as dialog } from "./dialog";
import { messages as files } from "./files";
import { messages as mcp } from "./mcp";
import { messages as memory } from "./memory";
import { messages as menu } from "./menu";
import { messages as messaging } from "./messaging";
import { messages as notification } from "./notification";
import { messages as onboarding } from "./onboarding";
import { messages as plugin } from "./plugin";
import { messages as queue } from "./queue";
import { messages as routine } from "./routine";
import { messages as server } from "./server";
import { shared } from "./shared";
import { messages as sidebar } from "./sidebar";
import { source } from "./source";
import { messages as startup } from "./startup";
import { messages as webClient } from "./webClient";
import { messages as window } from "./window";
import { messages as workflow } from "./workflow";

export const th = {
  ...shared,
  ...source,
  ...menu,
  ...notification,
  ...dialog,
  ...startup,
  ...window,
  ...app,
  ...attachment,
  ...queue,
  ...memory,
  ...plugin,
  ...server,
  ...mcp,
  ...messaging,
  ...webClient,
  ...account,
  ...onboarding,
  ...sidebar,
  ...agent,
  ...chat,
  ...composer,
  ...conversation,
  ...crewdeskWeb,
  ...channel,
  ...files,
  ...routine,
  ...agentSettings,
  ...workflow,
} as const satisfies PartialTranslation<AppMessages>;
