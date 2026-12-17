import { WEB_APP_GOOGLE_SIGN_IN_ERROR_PARAM } from "@openbot/contracts/google-sign-in";
import { isAvatarColor } from "@openbot/contracts/ipc";
import { isDynamicRecord, isString } from "@openbot/contracts/runtime-values";
import { normalizeEmailAddress } from "@openbot/contracts/validation";
import { Effect, Schema } from "effect";
import { createRemoteJWKSet, customFetch, jwtVerify } from "jose";
import { randomToken, sha256 } from "./crypto";
import { PERSISTENT_SESSION_EXPIRES_AT } from "./session-policy";
import type { AuthUser, WorkerBindings } from "./types";

export const WEB_GOOGLE_RETURN_PATH = "/api/browser/google/return";
export { WEB_APP_GOOGLE_SIGN_IN_ERROR_PARAM };

const GOOGLE_ISSUER = "https://accounts.google.com";
const PROVIDER_TIMEOUT_MS = 10_000;
const FLOW_SECONDS = 600;

export class GoogleSignInError extends Schema.TaggedError<GoogleSignInError>()("GoogleSignInError", {
  status: Schema.Number,
  code: Schema.String,
  message: Schema.String,
}) {
  constructor(status: number, code: string, message: string) {
    super({ status, code, message });
  }
}

class GoogleSignInOperationError extends Schema.TaggedError<GoogleSignInOperationError>()(
  "GoogleSignInOperationError",
  {},
) {}

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

interface ProviderMetadata {
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  jwksUri: string;
}

interface UserRow {
  id: string;
  email: string;
  name: string | null;
  avatar_url: string | null;
  analytics_enabled: number | null;
  chat_color: string | null;
}

function storeCall<A>(operation: () => Promise<A>): Effect.Effect<A, GoogleSignInOperationError> {
  return Effect.tryPromise({ try: operation, catch: () => new GoogleSignInOperationError({}) });
}

function providerCall<A>(operation: () => Promise<A>): Effect.Effect<A, GoogleSignInError> {
  return Effect.tryPromise({
    try: operation,
    catch: () =>
      new GoogleSignInError(502, "google_provider_unreachable", "Google did not answer. Try again."),
  });
}

function mapUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url,
    analyticsEnabled: row.analytics_enabled === null ? null : row.analytics_enabled === 1,
    chatColor: isAvatarColor(row.chat_color) ? row.chat_color : null,
  };
}

export class GoogleSignInService {
  readonly #database: D1Database;
  readonly #clientId: string | null;
  readonly #clientSecret: string | null;
  readonly #fetch: Fetch;
  readonly #now: () => number;

  constructor(
    bindings: Pick<WorkerBindings, "DB" | "GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET">,
    options: { fetch?: Fetch; now?: () => number } = {},
  ) {
    this.#database = bindings.DB;
    this.#clientId = bindings.GOOGLE_OAUTH_CLIENT_ID?.trim() || null;
    this.#clientSecret = bindings.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || null;
    this.#fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.#now = options.now ?? Date.now;
  }

  enabled(): boolean {
    return Boolean(this.#clientId && this.#clientSecret);
  }

  readonly start = Effect.fn("GoogleSignIn.start")(function* (
    this: GoogleSignInService,
    requestUrl: string,
  ): Effect.fn.Return<{ authorizationUrl: string; cookieValue: string; maxAge: number }, GoogleSignInError> {
    const clientId = this.#clientId;
    const clientSecret = this.#clientSecret;
    if (!clientId || !clientSecret) {
      return yield* new GoogleSignInError(
        503,
        "google_sign_in_not_configured",
        "Google sign-in is not configured on this server.",
      );
    }
    const metadata = yield* this.#discover();
    const state = randomToken(24);
    const verifier = randomToken(48);
    const nonce = randomToken(24);
    const challenge = yield* sha256(verifier).pipe(
      Effect.mapError(() => new GoogleSignInError(500, "google_sign_in_failed", "Could not start Google sign-in.")),
    );
    const url = new URL(metadata.authorizationEndpoint);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", new URL(WEB_GOOGLE_RETURN_PATH, requestUrl).toString());
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    url.searchParams.set("nonce", nonce);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    url.searchParams.set("prompt", "select_account");
    return {
      authorizationUrl: url.toString(),
      cookieValue: `${state}.${verifier}.${nonce}`,
      maxAge: FLOW_SECONDS,
    };
  });

  readonly finish = Effect.fn("GoogleSignIn.finish")(function* (
    this: GoogleSignInService,
    input: { code: string; state: string; cookieValue: string | null; requestUrl: string },
  ): Effect.fn.Return<{ sessionToken: string; user: AuthUser }, GoogleSignInError | GoogleSignInOperationError> {
    const clientId = this.#clientId;
    const clientSecret = this.#clientSecret;
    if (!clientId || !clientSecret) {
      return yield* new GoogleSignInError(
        503,
        "google_sign_in_not_configured",
        "Google sign-in is not configured on this server.",
      );
    }
    const [cookieState, verifier, nonce] = input.cookieValue?.split(".") ?? [];
    if (!cookieState || !verifier || !nonce || cookieState !== input.state) {
      return yield* new GoogleSignInError(
        400,
        "invalid_google_sign_in",
        "The Google sign-in did not finish. Try again.",
      );
    }
    if (!input.code || input.code.length > 4096) {
      return yield* new GoogleSignInError(
        400,
        "invalid_google_sign_in",
        "The Google sign-in did not finish. Try again.",
      );
    }
    const metadata = yield* this.#discover();
    const identity = yield* this.#redeem({
      metadata,
      clientId,
      clientSecret,
      code: input.code,
      verifier,
      nonce,
      redirectUri: new URL(WEB_GOOGLE_RETURN_PATH, input.requestUrl).toString(),
    });
    const now = this.#now();
    const user = yield* this.#upsertUser(identity, now);
    const session = { id: crypto.randomUUID(), token: randomToken() };
    const tokenHash = yield* sha256(session.token).pipe(
      Effect.mapError(() => new GoogleSignInOperationError({})),
    );
    yield* storeCall(() =>
      this.#database
        .prepare(
          `INSERT INTO auth_sessions(id, user_id, token_hash, expires_at, created_at, last_used_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(session.id, user.id, tokenHash, PERSISTENT_SESSION_EXPIRES_AT, now, now)
        .run(),
    );
    return { sessionToken: session.token, user };
  });

  readonly #upsertUser = Effect.fn("GoogleSignIn.upsertUser")(function* (
    this: GoogleSignInService,
    identity: { subject: string; email: string; name: string | null; picture: string | null },
    now: number,
  ): Effect.fn.Return<AuthUser, GoogleSignInOperationError> {
    const linked = yield* storeCall(() =>
      this.#database
        .prepare(
          `SELECT users.id, users.email, users.name, users.avatar_url, users.analytics_enabled, users.chat_color
           FROM company_sign_in_identities
           JOIN users ON users.id = company_sign_in_identities.user_id
           WHERE company_sign_in_identities.issuer = ? AND company_sign_in_identities.subject = ?`,
        )
        .bind(GOOGLE_ISSUER, identity.subject)
        .first<UserRow>(),
    );
    if (linked) return mapUser(linked);

    yield* storeCall(() =>
      this.#database.batch([
        this.#database
          .prepare(
            `INSERT INTO users(id, identity_key, email, name, avatar_url, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
          )
          .bind(
            crypto.randomUUID(),
            `email:${identity.email}`,
            identity.email,
            identity.name,
            identity.picture,
            now,
            now,
          ),
        this.#database
          .prepare(
            `INSERT INTO company_sign_in_identities(issuer, subject, user_id, created_at)
             SELECT ?, ?, id, ? FROM users WHERE email = ? ON CONFLICT DO NOTHING`,
          )
          .bind(GOOGLE_ISSUER, identity.subject, now, identity.email),
      ]),
    );

    const row = yield* storeCall(() =>
      this.#database
        .prepare(
          `SELECT users.id, users.email, users.name, users.avatar_url, users.analytics_enabled, users.chat_color
           FROM company_sign_in_identities
           JOIN users ON users.id = company_sign_in_identities.user_id
           WHERE company_sign_in_identities.issuer = ? AND company_sign_in_identities.subject = ?`,
        )
        .bind(GOOGLE_ISSUER, identity.subject)
        .first<UserRow>(),
    );
    if (row) return mapUser(row);

    const byEmail = yield* storeCall(() =>
      this.#database
        .prepare(
          "SELECT id, email, name, avatar_url, analytics_enabled, chat_color FROM users WHERE email = ?",
        )
        .bind(identity.email)
        .first<UserRow>(),
    );
    if (!byEmail) return yield* new GoogleSignInOperationError({});
    yield* storeCall(() =>
      this.#database
        .prepare(
          `INSERT INTO company_sign_in_identities(issuer, subject, user_id, created_at)
           VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
        )
        .bind(GOOGLE_ISSUER, identity.subject, byEmail.id, now)
        .run(),
    );
    return mapUser(byEmail);
  });

  readonly #redeem = Effect.fn("GoogleSignIn.redeem")(function* (
    this: GoogleSignInService,
    input: {
      metadata: ProviderMetadata;
      clientId: string;
      clientSecret: string;
      code: string;
      verifier: string;
      nonce: string;
      redirectUri: string;
    },
  ): Effect.fn.Return<
    { subject: string; email: string; name: string | null; picture: string | null },
    GoogleSignInError
  > {
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: input.redirectUri,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      code_verifier: input.verifier,
    });
    const tokens = yield* providerCall(async () => {
      const response = await this.#fetch(input.metadata.tokenEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body,
        redirect: "manual",
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
      return { ok: response.ok, value: await response.json().catch(() => null) };
    });
    if (!tokens.ok || !isDynamicRecord(tokens.value) || !isString(tokens.value.id_token)) {
      return yield* new GoogleSignInError(
        401,
        "google_provider_rejected",
        "Google did not accept this sign-in. Check the OAuth client settings.",
      );
    }
    const fetchImplementation = this.#fetch;
    const keys = createRemoteJWKSet(new URL(input.metadata.jwksUri), {
      timeoutDuration: PROVIDER_TIMEOUT_MS,
      [customFetch]: (url, options) => fetchImplementation(url, options),
    });
    const verified = yield* Effect.tryPromise({
      try: () =>
        jwtVerify(tokens.value.id_token, keys, {
          issuer: [GOOGLE_ISSUER, `${GOOGLE_ISSUER}/`],
          audience: input.clientId,
          algorithms: ["RS256"],
          clockTolerance: 60,
        }),
      catch: () =>
        new GoogleSignInError(401, "google_token_invalid", "Google gave a sign-in that cannot be checked."),
    });
    const claims = verified.payload;
    if (claims.nonce !== input.nonce || !isString(claims.sub) || !claims.sub) {
      return yield* new GoogleSignInError(401, "google_token_invalid", "Google gave a sign-in that cannot be checked.");
    }
    const email = normalizeEmailAddress(isString(claims.email) ? claims.email : "");
    if (!email || claims.email_verified === false) {
      return yield* new GoogleSignInError(
        403,
        "google_email_missing",
        "Google did not give a verified email address.",
      );
    }
    return {
      subject: claims.sub,
      email,
      name: isString(claims.name) ? claims.name : null,
      picture: isString(claims.picture) ? claims.picture : null,
    };
  });

  readonly #discover = Effect.fn("GoogleSignIn.discover")(function* (
    this: GoogleSignInService,
  ): Effect.fn.Return<ProviderMetadata, GoogleSignInError> {
    const document = yield* providerCall(async () => {
      const response = await this.#fetch(`${GOOGLE_ISSUER}/.well-known/openid-configuration`, {
        headers: { Accept: "application/json" },
        redirect: "manual",
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error("discovery");
      return response.json();
    });
    if (
      !isDynamicRecord(document) ||
      !isString(document.authorization_endpoint) ||
      !isString(document.token_endpoint) ||
      !isString(document.jwks_uri)
    ) {
      return yield* new GoogleSignInError(502, "google_provider_unreachable", "Google discovery failed.");
    }
    return {
      issuer: GOOGLE_ISSUER,
      authorizationEndpoint: document.authorization_endpoint,
      tokenEndpoint: document.token_endpoint,
      jwksUri: document.jwks_uri,
    };
  });
}

export function googleSignInErrorResponse(error: unknown): Response | null {
  if (error instanceof GoogleSignInError) {
    return new Response(JSON.stringify({ error: { code: error.code, message: error.message } }), {
      status: error.status,
      headers: { "Content-Type": "application/json" },
    });
  }
  return null;
}
