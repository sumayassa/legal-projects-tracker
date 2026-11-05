import { Role } from '@prisma/client';

export interface AuthUser {
  id: number;
  email: string;
  displayName: string;
  role: Role;
}

declare module 'express' {
  interface Request {
    user?: AuthUser;
  }
}
