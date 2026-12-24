import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../generated/prisma/client.js';

export const ROLES = 'roles';
export const ALLOW_WITHOUT_MFA = 'allowWithoutMfa';

export const ALL_ROLES: readonly UserRole[] = ['BUYER', 'BREEDER', 'ADMIN'];

export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);
export const AllowWithoutMfa = () => SetMetadata(ALLOW_WITHOUT_MFA, true);
