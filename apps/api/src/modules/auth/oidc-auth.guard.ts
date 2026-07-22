import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";

import type { AuthenticatedHttpRequest } from "./auth.types.js";
import { TokenVerifier } from "./oidc-token.verifier.js";

@Injectable()
export class OidcAuthGuard implements CanActivate {
  constructor(private readonly verifier: TokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedHttpRequest>();
    const authorization = request.headers.authorization;
    if (typeof authorization !== "string") {
      throw new UnauthorizedException("Bearer access token is required");
    }

    const match = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!match?.[1]) {
      throw new UnauthorizedException("Bearer access token is required");
    }

    request.principal = await this.verifier.verify(match[1]);
    return true;
  }
}
