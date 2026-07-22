import { randomUUID } from "node:crypto";

import { Injectable, type NestMiddleware } from "@nestjs/common";

interface HttpRequest {
  headers: Record<string, string | string[] | undefined>;
  requestId?: string;
}

interface HttpResponse {
  setHeader(name: string, value: string): void;
}

type Next = () => void;

const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class RequestSecurityMiddleware implements NestMiddleware {
  use(request: HttpRequest, response: HttpResponse, next: Next): void {
    const provided = request.headers["x-request-id"];
    const requestId =
      typeof provided === "string" && REQUEST_ID_PATTERN.test(provided) ? provided : randomUUID();
    request.requestId = requestId;
    response.setHeader("X-Request-ID", requestId);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  }
}
