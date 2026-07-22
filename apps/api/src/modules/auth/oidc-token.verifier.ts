import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createRemoteJWKSet, jwtVerify } from "jose";

import type { AuthenticatedPrincipal } from "./auth.types.js";

export abstract class TokenVerifier {
  abstract verify(token: string): Promise<AuthenticatedPrincipal>;
}

@Injectable()
export class OidcTokenVerifier extends TokenVerifier {
  private readonly audience: string;
  private readonly issuer: string;
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>;

  constructor(config: ConfigService) {
    super();
    this.issuer = config
      .get<string>("OIDC_ISSUER", "http://localhost:8080/realms/enterprise-qa")
      .replace(/\/$/, "");
    this.audience = config.get<string>("OIDC_AUDIENCE", "enterprise-qa-api");
    this.jwks = createRemoteJWKSet(
      new URL(`${this.issuer}/protocol/openid-connect/certs`),
    );
  }

  async verify(token: string): Promise<AuthenticatedPrincipal> {
    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        algorithms: ["RS256"],
        audience: this.audience,
        issuer: this.issuer,
      });
      if (!payload.sub) throw new Error("missing subject");

      const realmAccess = payload.realm_access;
      const roles =
        realmAccess &&
        typeof realmAccess === "object" &&
        "roles" in realmAccess &&
        Array.isArray(realmAccess.roles)
          ? realmAccess.roles.filter((role): role is string => typeof role === "string")
          : [];

      return {
        displayName:
          typeof payload.name === "string"
            ? payload.name
            : typeof payload.preferred_username === "string"
              ? payload.preferred_username
              : null,
        email: typeof payload.email === "string" ? payload.email : null,
        realmRoles: roles,
        subject: payload.sub,
      };
    } catch {
      // Do not expose signature, claim, key rotation, or network details to callers.
      throw new UnauthorizedException("Invalid or expired access token");
    }
  }
}
