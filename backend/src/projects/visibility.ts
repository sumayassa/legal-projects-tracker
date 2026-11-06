import { Prisma } from '@prisma/client';
import { AuthUser } from '../auth/auth.types';

/**
 * Confidential rule: a project is visible when it is not confidential, or the user is on its
 * access list, or the user is its lead. Being an admin does not reveal confidential projects.
 * Every read (lists, details, dashboard totals, chat tools) must go through this filter.
 */
export function visibleTo(user: AuthUser): Prisma.ProjectWhereInput {
  if (user.system) return {};
  return {
    OR: [
      { confidential: false },
      { access: { some: { userId: user.id } } },
      { members: { some: { isLead: true, teamMember: { userId: user.id } } } },
    ],
  };
}
