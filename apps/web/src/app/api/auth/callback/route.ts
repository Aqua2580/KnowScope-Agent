import { NextRequest, NextResponse } from "next/server";

import {
  exchangeAuthorizationCode,
  OIDC_RETURN_TO_COOKIE,
  OIDC_STATE_COOKIE,
  OIDC_VERIFIER_COOKIE,
  oidcConfig,
  pendingCookieOptions,
  safeEqual,
  sanitizeReturnTo,
  setAuthCookies,
  verifyAccessToken,
} from "../../../../lib/oidc";

export const runtime = "nodejs";

function clearPendingCookies(response: NextResponse): void {
  response.cookies.set(OIDC_STATE_COOKIE, "", { ...pendingCookieOptions(), maxAge: 0 });
  response.cookies.set(OIDC_VERIFIER_COOKIE, "", { ...pendingCookieOptions(), maxAge: 0 });
  response.cookies.set(OIDC_RETURN_TO_COOKIE, "", { ...pendingCookieOptions(), maxAge: 0 });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { webAppUrl } = oidcConfig();
  const failed = (): NextResponse => {
    const response = NextResponse.redirect(`${webAppUrl}/?authError=login_failed`);
    clearPendingCookies(response);
    return response;
  };

  const code = request.nextUrl.searchParams.get("code");
  const returnedState = request.nextUrl.searchParams.get("state");
  const expectedState = request.cookies.get(OIDC_STATE_COOKIE)?.value;
  const verifier = request.cookies.get(OIDC_VERIFIER_COOKIE)?.value;
  if (!code || !returnedState || !expectedState || !verifier || !safeEqual(returnedState, expectedState)) {
    return failed();
  }

  try {
    const tokens = await exchangeAuthorizationCode({
      code,
      redirectUri: `${webAppUrl}/api/auth/callback`,
      verifier,
    });
    await verifyAccessToken(tokens.accessToken);
    const returnTo = sanitizeReturnTo(request.cookies.get(OIDC_RETURN_TO_COOKIE)?.value ?? null);
    const response = NextResponse.redirect(`${webAppUrl}${returnTo}`);
    setAuthCookies(response, tokens);
    clearPendingCookies(response);
    return response;
  } catch {
    return failed();
  }
}
