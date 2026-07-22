import { NextResponse } from "next/server";

import { clearAuthCookies, getLogoutUrl } from "../../../../lib/oidc";

export const runtime = "nodejs";

export async function POST(): Promise<NextResponse> {
  const response = NextResponse.json({ logoutUrl: await getLogoutUrl() });
  clearAuthCookies(response);
  return response;
}
