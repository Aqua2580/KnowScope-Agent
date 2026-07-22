import { NextRequest, NextResponse } from "next/server";

import {
  ACCESS_TOKEN_COOKIE,
  clearAuthCookies,
  REFRESH_TOKEN_COOKIE,
  refreshAccessToken,
  setAuthCookies,
  verifyAccessToken,
} from "../../../../lib/oidc";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (accessToken) {
    try {
      const user = await verifyAccessToken(accessToken);
      return NextResponse.json({ authenticated: true, user });
    } catch {
      // The refresh path below handles expired access tokens.
    }
  }

  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  if (refreshToken) {
    try {
      const tokens = await refreshAccessToken(refreshToken);
      const user = await verifyAccessToken(tokens.accessToken);
      const response = NextResponse.json({ authenticated: true, user });
      setAuthCookies(response, tokens, refreshToken);
      return response;
    } catch {
      // Invalid or expired refresh tokens are cleared below.
    }
  }

  const response = NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  clearAuthCookies(response);
  return response;
}
