import { Invitation } from './invitation.js';
import {
  InvalidInvitationEmailError,
  InvitationNotFoundError,
} from './team.errors.js';

const createdAt = new Date('2026-01-10T12:00:00Z');
const invite = (email = ' Luis@Example.com ') =>
  Invitation.create(
    { id: 'i-1', merchantId: 'store-1', email, invitedBy: 'rosa', createdAt },
    7,
  );
const after = (days: number) =>
  new Date(createdAt.getTime() + days * 86_400_000);

describe('Invitation', () => {
  it('sirve solo al correo invitado', () => {
    expect(() =>
      invite().assertUsableBy('luis@example.com', createdAt),
    ).not.toThrow();
    expect(() => invite().assertUsableBy('ana@example.com', createdAt)).toThrow(
      InvitationNotFoundError,
    );
  });

  it('vence a los 7 días', () => {
    expect(invite().isExpired(after(6.9))).toBe(false);
    expect(() => invite().assertUsableBy('luis@example.com', after(7))).toThrow(
      InvitationNotFoundError,
    );
  });

  it('exige un correo válido', () => {
    expect(() => invite('luis')).toThrow(InvalidInvitationEmailError);
  });
});
