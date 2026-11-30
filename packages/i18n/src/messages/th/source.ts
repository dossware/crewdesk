import type { PartialTranslation } from "../../message";
import type { source as EnSource } from "../en/source";

/** Error/status strings fall back to English until a Thai catalog is added. */
export const source = {} as const satisfies PartialTranslation<typeof EnSource>;
