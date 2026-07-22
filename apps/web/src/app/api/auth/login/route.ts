import { NextRequest, NextResponse } from "next/server";

import {
  createPkce,
  getOidcMetadata,
  OIDC_RETURN_TO_COOKIE,
  OIDC_STATE_COOKIE,
  OIDC_VERIFIER_COOKIE,
  oidcConfig,
  pendingCookieOptions,
  sanitizeReturnTo,
} from "../../../../lib/oidc";

export const runtime = "nodejs";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const metadata = await getOidcMetadata();
  const { clientId, webAppUrl } = oidcConfig();
  const redirectUri = `${webAppUrl}/api/auth/callback`;
  const { challenge, state, verifier } = createPkce();
  const returnTo = sanitizeReturnTo(request.nextUrl.searchParams.get("returnTo"));
  const authorizationUrl = new URL(metadata.authorization_endpoint);
  authorizationUrl.searchParams.set("client_id", clientId);
  authorizationUrl.searchParams.set("redirect_uri", redirectUri);
  authorizationUrl.searchParams.set("response_type", "code");
  authorizationUrl.searchParams.set("scope", "openid profile email");
  authorizationUrl.searchParams.set("state", state);
  authorizationUrl.searchParams.set("code_challenge", challenge);
  authorizationUrl.searchParams.set("code_challenge_method", "S256");

  const response = NextResponse.redirect(authorizationUrl);
  response.cookies.set(OIDC_STATE_COOKIE, state, pendingCookieOptions());
  response.cookies.set(OIDC_VERIFIER_COOKIE, verifier, pendingCookieOptions());
  response.cookies.set(OIDC_RETURN_TO_COOKIE, returnTo, pendingCookieOptions());
  return response;
}
