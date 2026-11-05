import { Role } from '@prisma/client';
import { createRemoteJWKSet, JWTPayload, jwtVerify } from 'jose';
import { AppConfig } from '../config';

export interface EntraIdentity {
  oid: string;
  email: string;
  name: string;
  role: Role | null;
}

/** Validates Microsoft Entra ID access tokens issued for this API. */
export class EntraVerifier {
  private readonly jwks;
  private readonly issuer: string;

  constructor(private readonly cfg: AppConfig['entra']) {
    this.jwks = createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${cfg.tenantId}/discovery/v2.0/keys`));
    this.issuer = `https://login.microsoftonline.com/${cfg.tenantId}/v2.0`;
  }

  async verify(token: string): Promise<EntraIdentity> {
    const { payload } = await jwtVerify(token, this.jwks, { issuer: this.issuer, audience: this.cfg.audience });
    return identityFromClaims(payload, this.cfg);
  }
}

/** Maps token claims to an identity. Role comes from Entra security group membership. */
export function identityFromClaims(payload: JWTPayload, cfg: AppConfig['entra']): EntraIdentity {
  const groups = Array.isArray(payload.groups) ? (payload.groups as string[]) : [];
  const has = (g?: string) => !!g && groups.includes(g);
  const role: Role | null = has(cfg.groupAdmin) ? 'ADMIN' : has(cfg.groupAssistant) ? 'ASSISTANT' : has(cfg.groupExecutive) ? 'EXECUTIVE' : null;
  const email = String(payload.preferred_username ?? payload.upn ?? payload.email ?? '').toLowerCase();
  return { oid: String(payload.oid ?? ''), email, name: String(payload.name ?? email), role };
}
