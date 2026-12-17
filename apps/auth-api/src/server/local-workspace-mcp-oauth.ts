import { type DynamicRecord, isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { McpError } from "./local-workspace-mcp";

type FetchImpl = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface McpOAuthMetadata {
  resource: string;
  resourceName: string | null;
  authorizeEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint: string | null;
}

export interface McpTokenSet {
  accessToken: string;
  refreshToken: string | null;
  /** Epoch ms when the access token expires, or 0 when the server did not say. */
  expiresAt: number;
}

const MCP_OAUTH_SCOPE = "mcp";

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");
}

export function randomOAuthToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function pkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomOAuthToken(48);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

async function fetchJson(fetchImpl: FetchImpl, url: string): Promise<DynamicRecord | null> {
  const response = await fetchImpl(url, { method: "GET", headers: { Accept: "application/json" } }).catch(() => null);
  if (!response?.ok) return null;
  const value: unknown = await response.json().catch(() => null);
  return isDynamicRecord(value) ? value : null;
}

function wellKnownCandidates(base: string, suffix: string): string[] {
  const url = new URL(base);
  const path = url.pathname.replace(/\/$/u, "");
  return [`${url.origin}/.well-known/${suffix}${path}`, `${url.origin}/.well-known/${suffix}`];
}

/**
 * Discover how to sign in to an MCP server that answered 401. Follows RFC 9728
 * (protected resource metadata) and RFC 8414 (authorization server metadata).
 */
export async function discoverMcpOAuth(
  url: string,
  wwwAuthenticate: string | null,
  fetchImpl: FetchImpl = (input, init) => fetch(input, init),
): Promise<McpOAuthMetadata> {
  const hinted = wwwAuthenticate ? /resource_metadata="([^"]+)"/u.exec(wwwAuthenticate)?.[1] : undefined;
  const candidates = [...(hinted ? [hinted] : []), ...wellKnownCandidates(url, "oauth-protected-resource")];
  let resourceDoc: DynamicRecord | null = null;
  for (const candidate of candidates) {
    resourceDoc = await fetchJson(fetchImpl, candidate);
    if (resourceDoc) break;
  }
  const issuer = Array.isArray(resourceDoc?.authorization_servers)
    ? resourceDoc.authorization_servers.find(isString)
    : undefined;
  if (!issuer) throw new McpError("This MCP server asks for sign-in, but it did not describe where to sign in.");

  let serverDoc: DynamicRecord | null = null;
  for (const candidate of [
    ...wellKnownCandidates(issuer, "oauth-authorization-server"),
    ...wellKnownCandidates(issuer, "openid-configuration"),
  ]) {
    serverDoc = await fetchJson(fetchImpl, candidate);
    if (serverDoc?.authorization_endpoint && serverDoc?.token_endpoint) break;
    serverDoc = null;
  }
  if (!serverDoc || !isString(serverDoc.authorization_endpoint) || !isString(serverDoc.token_endpoint)) {
    throw new McpError("This MCP server's sign-in page could not be found.");
  }
  const methods = Array.isArray(serverDoc.code_challenge_methods_supported)
    ? serverDoc.code_challenge_methods_supported
    : ["S256"];
  if (!methods.includes("S256")) throw new McpError("This MCP server does not support secure sign-in (PKCE S256).");

  return {
    resource: isString(resourceDoc?.resource) ? resourceDoc.resource : url,
    resourceName: isString(resourceDoc?.resource_name) ? resourceDoc.resource_name : null,
    authorizeEndpoint: serverDoc.authorization_endpoint,
    tokenEndpoint: serverDoc.token_endpoint,
    registrationEndpoint: isString(serverDoc.registration_endpoint) ? serverDoc.registration_endpoint : null,
  };
}

export async function registerOAuthClient(
  registrationEndpoint: string,
  redirectUri: string,
  clientName: string,
  fetchImpl: FetchImpl = (input, init) => fetch(input, init),
): Promise<string> {
  const response = await fetchImpl(registrationEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_name: clientName,
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  }).catch(() => null);
  const value: unknown = await response?.json().catch(() => null);
  if (!response?.ok || !isDynamicRecord(value) || !isString(value.client_id)) {
    throw new McpError("The MCP server did not accept a sign-in client registration.");
  }
  return value.client_id;
}

export function buildAuthorizeUrl(input: {
  authorizeEndpoint: string;
  clientId: string;
  redirectUri: string;
  state: string;
  challenge: string;
  resource: string;
}): string {
  const url = new URL(input.authorizeEndpoint);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("state", input.state);
  url.searchParams.set("code_challenge", input.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("resource", input.resource);
  url.searchParams.set("scope", MCP_OAUTH_SCOPE);
  return url.toString();
}

async function postToken(
  tokenEndpoint: string,
  form: Record<string, string>,
  fetchImpl: FetchImpl,
): Promise<McpTokenSet> {
  const response = await fetchImpl(tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(form).toString(),
  }).catch(() => null);
  const value: unknown = await response?.json().catch(() => null);
  if (!response?.ok || !isDynamicRecord(value) || !isString(value.access_token)) {
    throw new McpError("The MCP server did not give a sign-in token. Try signing in again.");
  }
  const expiresIn = typeof value.expires_in === "number" ? value.expires_in : 0;
  return {
    accessToken: value.access_token,
    refreshToken: isString(value.refresh_token) ? value.refresh_token : null,
    expiresAt: expiresIn > 0 ? Date.now() + expiresIn * 1000 : 0,
  };
}

export function exchangeAuthorizationCode(input: {
  tokenEndpoint: string;
  code: string;
  verifier: string;
  clientId: string;
  redirectUri: string;
  resource: string;
  fetchImpl?: FetchImpl;
}): Promise<McpTokenSet> {
  return postToken(
    input.tokenEndpoint,
    {
      grant_type: "authorization_code",
      code: input.code,
      code_verifier: input.verifier,
      client_id: input.clientId,
      redirect_uri: input.redirectUri,
      resource: input.resource,
    },
    input.fetchImpl ?? ((url, init) => fetch(url, init)),
  );
}

export function refreshAccessToken(input: {
  tokenEndpoint: string;
  refreshToken: string;
  clientId: string;
  resource: string;
  fetchImpl?: FetchImpl;
}): Promise<McpTokenSet> {
  return postToken(
    input.tokenEndpoint,
    {
      grant_type: "refresh_token",
      refresh_token: input.refreshToken,
      client_id: input.clientId,
      resource: input.resource,
    },
    input.fetchImpl ?? ((url, init) => fetch(url, init)),
  );
}
