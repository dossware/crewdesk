import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { toSnakeCase } from "../src/case";
import * as S from "../src/schemas";
import { openHarness } from "./harness";

const OpenApiDocument = z.object({
  openapi: z.string(),
  info: z.object({ title: z.string() }),
  paths: z.record(z.string(), z.record(z.string(), z.unknown())),
  components: z.object({
    schemas: z.record(z.string(), z.unknown()),
  }),
});

const METHODS = ["get", "post", "put", "patch", "delete"];

const REQUEST_SCHEMAS: Record<string, z.ZodType> = {
  AgentCreate: S.AgentCreate,
  AgentUpdate: S.AgentUpdate,
  AgentTaskCreate: S.AgentTaskCreate,
  AgentTaskUpdate: S.AgentTaskUpdate,
  MessageSend: S.MessageSend,
  MessageStatusUpdate: S.MessageStatusUpdate,
  ChannelCreate: S.ChannelCreate,
  ChannelUpdate: S.ChannelUpdate,
  ChannelMessageCreate: S.ChannelMessageCreate,
  ChannelTaskCreate: S.ChannelTaskCreate,
  ChannelTaskUpdate: S.ChannelTaskUpdate,
  AttachmentCreate: S.AttachmentCreate,
};

function propertyNames(schema: unknown): string[] {
  if (schema === null || typeof schema !== "object" || !("properties" in schema)) return [];
  const properties = schema.properties;
  if (properties === null || typeof properties !== "object" || Array.isArray(properties)) return [];
  return Object.keys(properties);
}

function loadSpec() {
  return OpenApiDocument.parse(Bun.YAML.parse(readFileSync(new URL("../openapi.yaml", import.meta.url), "utf8")));
}

describe("OpenAPI 3.1 spec", () => {
  test("documents exactly the routes the server has", async () => {
    const spec = loadSpec();
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.info.title).toBe("crewdesk API");
    const documented = Object.entries(spec.paths)
      .flatMap(([path, item]) =>
        Object.keys(item)
          .filter((key) => METHODS.includes(key))
          .map((method) => `${method.toUpperCase()} ${path}`),
      )
      .sort();
    const h = await openHarness("sqlite");
    const served = h.api.routeList().sort();
    await h.close();
    expect(documented).toEqual(served);
  });

  test("request schemas match the snake_case keys of the zod schemas", () => {
    const spec = loadSpec();
    for (const [name, schema] of Object.entries(REQUEST_SCHEMAS)) {
      const json = z.toJSONSchema(schema);
      const expected = propertyNames(json).map(toSnakeCase).sort();
      const documented = propertyNames(spec.components.schemas[name]).sort();
      expect({ name, documented }).toEqual({ name, documented: expected });
    }
  });

  test("/openapi.json is the same document and /docs loads Scalar", async () => {
    const h = await openHarness("sqlite");
    const jsonReply = await h.api.fetch(new Request("http://api.test/openapi.json"));
    expect(jsonReply.status).toBe(200);
    const fromJson = OpenApiDocument.parse(await jsonReply.json());
    const fromFile = loadSpec();
    expect(fromJson).toEqual(fromFile);
    const docs = await h.api.fetch(new Request("http://api.test/docs"));
    expect(docs.status).toBe(200);
    expect(await docs.text()).toContain("@scalar/api-reference@1.85.0");
    await h.close();
  });
});
