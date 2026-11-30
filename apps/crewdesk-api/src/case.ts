// JSON field names on the wire are snake_case. The store and zod schemas stay camelCase; this
// module is the HTTP boundary.

const SNAKE_SEGMENT = /_([a-z])/gu;
const CAMEL_BOUNDARY = /[A-Z]/gu;

export type JsonValue = string | number | boolean | null | JsonValue[] | JsonObject;
export type JsonObject = { [key: string]: JsonValue };

export function toSnakeCase(key: string): string {
  return key.replace(CAMEL_BOUNDARY, (letter) => `_${letter.toLowerCase()}`);
}

export function toCamelCase(key: string): string {
  return key.replace(SNAKE_SEGMENT, (_match, letter: string) => letter.toUpperCase());
}

export class DuplicateCaseError extends Error {
  readonly snake: string;
  readonly camel: string;

  constructor(snake: string, camel: string) {
    super(`send ${snake} or ${camel}, not both`);
    this.name = "DuplicateCaseError";
    this.snake = snake;
    this.camel = camel;
  }
}

export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return true;
  }
  if (Array.isArray(value)) return value.every(isJsonValue);
  if (typeof value === "object") return Object.values(value).every(isJsonValue);
  return false;
}

export function snakeCaseKeys(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(snakeCaseKeys);
  if (value !== null && typeof value === "object") {
    const result: JsonObject = {};
    for (const [key, child] of Object.entries(value)) {
      result[toSnakeCase(key)] = snakeCaseKeys(child);
    }
    return result;
  }
  return value;
}

/** Recursively renames snake_case keys to camelCase. camelCase keys pass through. */
export function camelCaseKeys(value: JsonValue): JsonValue {
  if (Array.isArray(value)) return value.map(camelCaseKeys);
  if (value !== null && typeof value === "object") {
    const result: JsonObject = {};
    for (const [key, child] of Object.entries(value)) {
      const camel = toCamelCase(key);
      if (Object.hasOwn(result, camel) && key !== camel) {
        throw new DuplicateCaseError(toSnakeCase(camel), camel);
      }
      result[camel] = camelCaseKeys(child);
    }
    return result;
  }
  return value;
}
