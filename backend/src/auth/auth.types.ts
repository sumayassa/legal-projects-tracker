import { Role } from '@prisma/client';

export interface AuthUser {
  id: number;
  email: string;
  displayName: string;
  role: Role;
  /** Set only by the signed n8n channel: the mailbox agent must match emails to every project, confidential ones included. */
  system?: boolean;
}

declare module 'express' {
  interface Request {
    user?: AuthUser;
  }
}
