import { createParamDecorator, ExecutionContext, UnauthorizedException } from "@nestjs/common";

import type { AuthenticatedHttpRequest, AuthenticatedPrincipal } from "./auth.types.js";

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedPrincipal => {
    const request = context.switchToHttp().getRequest<AuthenticatedHttpRequest>();
    if (!request.principal) throw new UnauthorizedException("Authenticated identity is missing");
    return request.principal;
  },
);
