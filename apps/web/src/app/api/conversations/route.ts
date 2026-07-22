import { NextRequest, NextResponse } from "next/server";

import { proxyConversation } from "../../../lib/conversation-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: NextRequest): Promise<NextResponse> {
  return proxyConversation(request);
}
