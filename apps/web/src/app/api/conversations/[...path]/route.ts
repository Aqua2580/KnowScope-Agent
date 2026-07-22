import { NextRequest, NextResponse } from "next/server";

import { proxyConversation } from "../../../../lib/conversation-proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ path: string[] }>;
}

async function proxy(request: NextRequest, context: RouteContext): Promise<NextResponse> {
  const { path } = await context.params;
  return proxyConversation(request, path);
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
