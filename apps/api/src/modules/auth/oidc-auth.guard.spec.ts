import type { ExecutionContext } from "@nestjs/common";
import { UnauthorizedException } from "@nestjs/common";

import type { AuthenticatedHttpRequest, AuthenticatedPrincipal } from "./auth.types.js";
import { OidcAuthGuard } from "./oidc-auth.guard.js";
import { TokenVerifier } from "./oidc-token.verifier.js";

class FakeVerifier extends TokenVerifier {
  constructor(private readonly principal: AuthenticatedPrincipal) {
    super();
  }

  async verify(_token: string): Promise<AuthenticatedPrincipal> {
    return this.principal;
  }
}

function contextFor(request: AuthenticatedHttpRequest): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const principal: AuthenticatedPrincipal = {
  displayName: "HR Employee",
  email: "hr.employee@nova.demo",
  realmRoles: ["employee"],
  subject: "keycloak-subject-hr",
};

describe("OidcAuthGuard", () => {
  it("rejects a request without a bearer token", async () => {
    const guard = new OidcAuthGuard(new FakeVerifier(principal));
    await expect(guard.canActivate(contextFor({ headers: {} }))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it("verifies the token and attaches the authenticated principal", async () => {
    const request: AuthenticatedHttpRequest = {
      headers: { authorization: "Bearer signed-token" },
    };
    const verifier = new FakeVerifier(principal);
    const verifySpy = vi.spyOn(verifier, "verify");

    await expect(new OidcAuthGuard(verifier).canActivate(contextFor(request))).resolves.toBe(true);

    expect(verifySpy).toHaveBeenCalledWith("signed-token");
    expect(request.principal).toEqual(principal);
  });
});
