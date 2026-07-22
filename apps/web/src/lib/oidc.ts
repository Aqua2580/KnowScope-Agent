import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { createRemoteJWKSet, jwtVerify } from "jose";
import type { NextResponse } from "next/server";

export const ACCESS_TOKEN_COOKIE = "enterprise_qa_access_token";
export const REFRESH_TOKEN_COOKIE = "enterprise_qa_refresh_token";
export const OIDC_STATE_COOKIE = "enterprise_qa_oidc_state";
export const OIDC_VERIFIER_COOKIE = "enterprise_qa_oidc_verifier";
export const OIDC_RETURN_TO_COOKIE = "enterprise_qa_return_to";

interface OidcMetadata {
  authorization_endpoint: string;
  end_session_endpoint?: string;
  issuer: string;
  jwks_uri: string;
  token_endpoint: string;
}

export interface OidcUser {
  displayName: string;
  email: string | null;
  roles: string[];
  subject: string;
}

export interface OidcTokenSet {
  accessToken: string;
  expiresIn: number;
  refreshExpiresIn: number;
  refreshToken?: string;
}

let metadataPromise: Promise<OidcMetadata> | null = null;
let remoteJwks: ReturnType<typeof createRemoteJWKSet> | null = null;

export function oidcConfig() {
  return {
    apiAudience: process.env.OIDC_AUDIENCE ?? "enterprise-qa-api",
    apiBaseUrl: (process.env.API_BASE_URL ?? "http://localhost:4000").replace(/\/$/, ""),
    clientId: process.env.OIDC_CLIENT_ID ?? "enterprise-qa-web",
    issuer: (process.env.OIDC_ISSUER ?? "http://localhost:8080/realms/enterprise-qa").replace(
      /\/$/,
      "",
    ),
    webAppUrl: (process.env.WEB_APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  };
}

export function secureCookie(): boolean {
  return process.env.NODE_ENV === "production";
}

export function authCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    maxAge,
    path: "/",
    sameSite: "lax" as const,
    secure: secureCookie(),
  };
}

export function pendingCookieOptions() {
  return {
    httpOnly: true,
    maxAge: 600,
    path: "/api/auth",
    sameSite: "lax" as const,
    secure: secureCookie(),
  };
}

export async function getOidcMetadata(): Promise<OidcMetadata> {
  if (!metadataPromise) {
    const { issuer } = oidcConfig();
    metadataPromise = fetch(`${issuer}/.well-known/openid-configuration`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    }).then(async (response) => {
      if (!response.ok) throw new Error(`OIDC discovery failed with HTTP ${response.status}`);
      const metadata = (await response.json()) as Partial<OidcMetadata>;
      if (
        metadata.issuer !== issuer ||
        !metadata.authorization_endpoint ||
        !metadata.jwks_uri ||
        !metadata.token_endpoint
      ) {
        throw new Error("OIDC discovery returned an invalid configuration");
      }
      return metadata as OidcMetadata;
    });
  }
  return metadataPromise;
}

export function createPkce(): { challenge: string; state: string; verifier: string } {
  const verifier = randomBytes(32).toString("base64url");
  return {
    challenge: createHash("sha256").update(verifier).digest("base64url"),
    state: randomBytes(24).toString("base64url"),
    verifier,
  };
}

export function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

async function requestTokens(parameters: URLSearchParams): Promise<OidcTokenSet> {
  const metadata = await getOidcMetadata();
  const response = await fetch(metadata.token_endpoint, {
    body: parameters,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    method: "POST",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`OIDC token exchange failed with HTTP ${response.status}`);

  const body = (await response.json()) as Record<string, unknown>;
  if (typeof body.access_token !== "string" || typeof body.expires_in !== "number") {
    throw new Error("OIDC token response is incomplete");
  }
  return {
    accessToken: body.access_token,
    expiresIn: body.expires_in,
    refreshExpiresIn:
      typeof body.refresh_expires_in === "number" ? body.refresh_expires_in : 28_800,
    refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : undefined,
  };
}

export async function exchangeAuthorizationCode(input: {
  code: string;
  redirectUri: string;
  verifier: string;
}): Promise<OidcTokenSet> {
  const { clientId } = oidcConfig();
  return requestTokens(
    new URLSearchParams({
      client_id: clientId,
      code: input.code,
      code_verifier: input.verifier,
      grant_type: "authorization_code",
      redirect_uri: input.redirectUri,
    }),
  );
}

export async function refreshAccessToken(refreshToken: string): Promise<OidcTokenSet> {
  const { clientId } = oidcConfig();
  const tokens = await requestTokens(
    new URLSearchParams({
      client_id: clientId,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  );
  return { ...tokens, refreshToken: tokens.refreshToken ?? refreshToken };
}

export async function verifyAccessToken(accessToken: string): Promise<OidcUser> {
  const metadata = await getOidcMetadata();
  if (!remoteJwks) remoteJwks = createRemoteJWKSet(new URL(metadata.jwks_uri));
  const { apiAudience, issuer } = oidcConfig();
  const { payload } = await jwtVerify(accessToken, remoteJwks, {
    algorithms: ["RS256"],
    audience: apiAudience,
    issuer,
  });
  const realmAccess = payload.realm_access;
  const realmRoles =
    realmAccess && typeof realmAccess === "object"
      ? (realmAccess as { roles?: unknown }).roles
      : undefined;
  const roles = Array.isArray(realmRoles)
    ? realmRoles.filter((role): role is string => typeof role === "string")
    : [];
  const displayName =
    typeof payload.name === "string"
      ? payload.name
      : typeof payload.preferred_username === "string"
        ? payload.preferred_username
        : "企业用户";
  if (!payload.sub) throw new Error("OIDC access token has no subject");
  return {
    displayName,
    email: typeof payload.email === "string" ? payload.email : null,
    roles,
    subject: payload.sub,
  };
}

export function setAuthCookies(
  response: NextResponse,
  tokens: OidcTokenSet,
  previousRefreshToken?: string,
): void {
  response.cookies.set(
    ACCESS_TOKEN_COOKIE,
    tokens.accessToken,
    authCookieOptions(Math.max(30, tokens.expiresIn)),
  );
  const refreshToken = tokens.refreshToken ?? previousRefreshToken;
  if (refreshToken) {
    response.cookies.set(
      REFRESH_TOKEN_COOKIE,
      refreshToken,
      authCookieOptions(Math.max(60, tokens.refreshExpiresIn)),
    );
  }
}

export function clearAuthCookies(response: NextResponse): void {
  response.cookies.set(ACCESS_TOKEN_COOKIE, "", authCookieOptions(0));
  response.cookies.set(REFRESH_TOKEN_COOKIE, "", authCookieOptions(0));
}

export async function getLogoutUrl(): Promise<string> {
  const { clientId, issuer, webAppUrl } = oidcConfig();
  const metadata = await getOidcMetadata().catch(() => null);
  const endpoint = metadata?.end_session_endpoint ?? `${issuer}/protocol/openid-connect/logout`;
  const url = new URL(endpoint);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("post_logout_redirect_uri", webAppUrl);
  return url.toString();
}

export function sanitizeReturnTo(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/";
}
