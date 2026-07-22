import { Module } from "@nestjs/common";

import { OidcAuthGuard } from "./oidc-auth.guard.js";
import { OidcTokenVerifier, TokenVerifier } from "./oidc-token.verifier.js";

@Module({
  providers: [
    OidcAuthGuard,
    OidcTokenVerifier,
    { provide: TokenVerifier, useExisting: OidcTokenVerifier },
  ],
  exports: [OidcAuthGuard, TokenVerifier],
})
export class AuthModule {}
