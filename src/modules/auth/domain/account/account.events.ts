import type { DomainEvent } from '../../../../kernel/domain-event.js';

export const ADMIN_REVOKED = 'auth.admin-revoked';

/** La cuenta dejó de administrar y quedó como cliente. */
export interface AdminRevoked extends DomainEvent {
  readonly name: typeof ADMIN_REVOKED;
  readonly accountId: string;
}
