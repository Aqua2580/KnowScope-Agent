import { NextRequest, NextResponse } from "next/server";

import {
  ACCESS_TOKEN_COOKIE,
  clearAuthCookies,
  oidcConfig,
  REFRESH_TOKEN_COOKIE,
  refreshAccessToken,
  setAuthCookies,
  verifyAccessToken,
} from "../../../../../lib/oidc";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isAllowedOrigin(origin: string, expectedOrigin: string): boolean {
  if (origin === expectedOrigin) return true;
  const provided = new URL(origin);
  const expected = new URL(expectedOrigin);
  const loopbackHosts = new Set(["127.0.0.1", "localhost"]);
  return (
    provided.protocol === "http:" &&
    expected.protocol === "http:" &&
    provided.port === expected.port &&
    loopbackHosts.has(provided.hostname) &&
    loopbackHosts.has(expected.hostname)
  );
}

async function callApi(
  accessToken: string,
  body: string,
  signal: AbortSignal,
): Promise<Response> {
  const { apiBaseUrl } = oidcConfig();
  return fetch(`${apiBaseUrl}/api/v1/agent/query/stream`, {
    body,
    cache: "no-store",
    headers: {
      Accept: "text/event-stream",
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    method: "POST",
    signal,
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const origin = request.headers.get("origin");
  const expectedOrigin = new URL(oidcConfig().webAppUrl).origin;
  if (origin && !isAllowedOrigin(origin, expectedOrigin)) {
    return NextResponse.json({ message: "请求来源无效" }, { status: 403 });
  }

  const body = await request.text();
  let accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  if (!accessToken) {
    return NextResponse.json({ message: "请先登录企业账号" }, { status: 401 });
  }

  let upstream = await callApi(accessToken, body, request.signal);
  let refreshedTokens = null;
  if (upstream.status === 401 && refreshToken) {
    try {
      refreshedTokens = await refreshAccessToken(refreshToken);
      await verifyAccessToken(refreshedTokens.accessToken);
      accessToken = refreshedTokens.accessToken;
      upstream = await callApi(accessToken, body, request.signal);
    } catch {
      const response = NextResponse.json({ message: "登录已过期，请重新登录" }, { status: 401 });
      clearAuthCookies(response);
      return response;
    }
  }

  const response = new NextResponse(upstream.body, {
    headers: {
      "Cache-Control": "no-cache, no-transform",
      "Content-Type": upstream.headers.get("content-type") ?? "application/json; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
    status: upstream.status,
  });
  if (refreshedTokens) setAuthCookies(response, refreshedTokens, refreshToken);
  return response;
}
