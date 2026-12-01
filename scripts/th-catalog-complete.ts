import { createOpenBotLogger } from "@openbot/logging";
import { en } from "../packages/i18n/src/messages/en/index";
import { source as enSource } from "../packages/i18n/src/messages/en/source";
import { th } from "../packages/i18n/src/messages/th/index";
import { source as thSource } from "../packages/i18n/src/messages/th/source";

const logger = createOpenBotLogger("th-catalog-complete");

function missingKeys(english: typeof en | typeof enSource, thai: typeof th | typeof thSource, label: string): string[] {
  return Object.keys(english)
    .filter((key) => !(key in thai))
    .map((key) => `${label}: ${key}`);
}

const missing = [...missingKeys(en, th, "app"), ...missingKeys(enSource, thSource, "source")];

if (missing.length > 0) {
  const preview = missing.slice(0, 40);
  logger.error(
    [
      `Thai catalog is missing ${missing.length} English key(s). Translate them in packages/i18n/src/messages/th.`,
      ...preview.map((line) => `  ${line}`),
      ...(missing.length > 40 ? ["  …"] : []),
    ].join("\n"),
  );
  process.exitCode = 1;
} else {
  logger.info(
    `Thai catalog complete: ${Object.keys(th).length} app keys and ${Object.keys(thSource).length} source keys.`,
  );
}
