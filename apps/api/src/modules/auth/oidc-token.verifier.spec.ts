import { createServer, type Server } from "node:http";
import { once } from "node:events";

import { UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";

import { OidcTokenVerifier } from "./oidc-token.verifier.js";

describe("OidcTokenVerifier", () => {
  let issuer: string;
  let privateKey: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
  let publicJwk: JWK;
  let server: Server;

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256", { extractable: true });
    privateKey = pair.privateKey;
    publicJwk = {
      ...(await exportJWK(pair.publicKey)),
      alg: "RS256",
      kid: "test-key",
      use: "sig",
    };
    server = createServer((_request, response) => {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ keys: [publicJwk] }));
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("test JWKS server failed");
    issuer = `http://127.0.0.1:${address.port}/realms/enterprise-qa`;
  });

  afterAll(async () => {
    server.close();
    await once(server, "close");
  });

  async function token(audience: string): Promise<string> {
    return new SignJWT({
      email: "hr.employee@nova.demo",
      name: "HR Employee",
      realm_access: { roles: ["employee"] },
    })
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .setSubject("keycloak-subject-hr")
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
  }

  function verifier(): OidcTokenVerifier {
    return new OidcTokenVerifier(
      new ConfigService({ OIDC_AUDIENCE: "enterprise-qa-api", OIDC_ISSUER: issuer }),
    );
  }

  it("verifies an RS256 token through the configured issuer JWKS", async () => {
    await expect(verifier().verify(await token("enterprise-qa-api"))).resolves.toEqual({
      displayName: "HR Employee",
      email: "hr.employee@nova.demo",
      realmRoles: ["employee"],
      subject: "keycloak-subject-hr",
    });
  });

  it("rejects a correctly signed token issued for another audience", async () => {
    await expect(verifier().verify(await token("another-api"))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
