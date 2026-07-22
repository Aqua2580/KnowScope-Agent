export interface AuthenticatedPrincipal {
  subject: string;
  email: string | null;
  displayName: string | null;
  realmRoles: readonly string[];
}

export interface AuthenticatedHttpRequest {
  headers: {
    authorization?: string | string[];
  };
  principal?: AuthenticatedPrincipal;
}
