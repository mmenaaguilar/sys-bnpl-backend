import { SetMetadata } from '@nestjs/common';
import type { Role } from './authenticated-user.js';

export const IS_PUBLIC = 'isPublic';
export const ALLOWED_ROLES = 'allowedRoles';

/** Abre la ruta a peticiones sin usuario, como los webhooks. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Limita la ruta a ciertos roles y a los que los incluyen. Sin él, basta con estar identificado. */
export const AllowRoles = (...roles: Role[]) =>
  SetMetadata(ALLOWED_ROLES, roles);
