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

interface RouteContext {
  params: Promise<{ path: string[] }>;
}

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
  request: NextRequest,
  pathSegments: string[],
  accessToken: string,
  body: ArrayBuffer | undefined,
): Promise<Response> {
  const { apiBaseUrl } = oidcConfig();
  const target = new URL(
    `${apiBaseUrl}/api/v1/admin/knowledge/${pathSegments.map(encodeURIComponent).join("/")}`,
  );
  target.search = request.nextUrl.search;
  const contentType = request.headers.get("content-type");
  return fetch(target, {
    body,
    cache: "no-store",
    headers: {
      Accept: request.headers.get("accept") ?? "application/json",
      Authorization: `Bearer ${accessToken}`,
      ...(contentType ? { "Content-Type": contentType } : {}),
    },
    method: request.method,
    signal: request.signal,
  });
}

async function proxy(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const origin = request.headers.get("origin");
  const expectedOrigin = new URL(oidcConfig().webAppUrl).origin;
  if (origin && !isAllowedOrigin(origin, expectedOrigin)) {
    return NextResponse.json({ message: "请求来源无效" }, { status: 403 });
  }

  const accessToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  if (!accessToken) return NextResponse.json({ message: "请先登录企业账号" }, { status: 401 });

  const { path } = await context.params;
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  let upstream: Response;
  try {
    upstream = await callApi(request, path, accessToken, body);
  } catch {
    return NextResponse.json({ message: "企业知识管理服务暂时不可用" }, { status: 502 });
  }

  let refreshedTokens = null;
  if (upstream.status === 401 && refreshToken) {
    try {
      refreshedTokens = await refreshAccessToken(refreshToken);
      await verifyAccessToken(refreshedTokens.accessToken);
      upstream = await callApi(request, path, refreshedTokens.accessToken, body);
    } catch {
      const response = NextResponse.json({ message: "登录已过期，请重新登录" }, { status: 401 });
      clearAuthCookies(response);
      return response;
    }
  }

  const response = new NextResponse(upstream.status === 204 ? null : upstream.body, {
    headers: {
      "Cache-Control": "no-store",
      ...(upstream.headers.get("content-type")
        ? { "Content-Type": upstream.headers.get("content-type")! }
        : {}),
    },
    status: upstream.status,
  });
  if (refreshedTokens) setAuthCookies(response, refreshedTokens, refreshToken);
  if (upstream.status === 401) clearAuthCookies(response);
  return response;
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
