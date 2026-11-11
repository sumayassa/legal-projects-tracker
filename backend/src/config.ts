import { parseWeekend } from './common/working-days';

export type AuthMode = 'entra' | 'dev';

export interface AppConfig {
  port: number;
  authMode: AuthMode;
  entra: {
    tenantId: string;
    audience: string;
    groupExecutive?: string;
    groupAssistant?: string;
    groupAdmin?: string;
  };
  weekend: number[];
  corsOrigin?: string;
  agent: {
    /** Shared secret for HMAC-signed calls between n8n and the API. Agent routes are off without it. */
    secret?: string;
    /** Extractions at or above this confidence are applied without review. */
    autoApplyConfidence: number;
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const authMode = (env.AUTH_MODE ?? 'entra') as AuthMode;
  if (authMode !== 'entra' && authMode !== 'dev') throw new Error('AUTH_MODE must be "entra" or "dev"');
  if (authMode === 'dev' && env.NODE_ENV === 'production') {
    throw new Error('AUTH_MODE=dev is not allowed when NODE_ENV=production');
  }
  if (authMode === 'entra' && (!env.ENTRA_TENANT_ID || !env.ENTRA_API_AUDIENCE)) {
    throw new Error('ENTRA_TENANT_ID and ENTRA_API_AUDIENCE are required when AUTH_MODE=entra');
  }
  return {
    port: Number(env.PORT ?? 4000),
    authMode,
    entra: {
      tenantId: env.ENTRA_TENANT_ID ?? '',
      audience: env.ENTRA_API_AUDIENCE ?? '',
      groupExecutive: env.ENTRA_GROUP_EXECUTIVE,
      groupAssistant: env.ENTRA_GROUP_ASSISTANT,
      groupAdmin: env.ENTRA_GROUP_ADMIN,
    },
    weekend: parseWeekend(env.WEEKEND_DAYS),
    corsOrigin: env.CORS_ORIGIN,
    agent: {
      secret: env.AGENT_WEBHOOK_SECRET || undefined,
      autoApplyConfidence: Number(env.AGENT_AUTO_APPLY_CONFIDENCE ?? 0.85),
    },
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
