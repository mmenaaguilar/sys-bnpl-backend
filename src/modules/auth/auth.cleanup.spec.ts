import { MemoryUnitOfWork } from '../../infrastructure/adapters/memory.unit-of-work.js';
import { LoginCodeMemoryRepository } from './adapters/memory/login-code-memory.repository.js';
import { PasswordAttemptsMemoryRepository } from './adapters/memory/password-attempts-memory.repository.js';
import { SessionMemoryRepository } from './adapters/memory/session-memory.repository.js';
import { LoginCode } from './domain/login-code/login-code.js';
import { PasswordAttempts } from './domain/password-attempts/password-attempts.js';

describe('Borrado de datos vencidos de auth', () => {
  const now = new Date('2026-01-10T15:00:00Z');
  const minutes = (count: number) => new Date(now.getTime() + count * 60_000);
  const unitOfWork = new MemoryUnitOfWork();

  it('borra las sesiones vencidas y deja las vigentes', async () => {
    const sessions = new SessionMemoryRepository(unitOfWork);
    for (const [tokenHash, expiresAt] of [
      ['old', now],
      ['current', minutes(1)],
    ] as const) {
      await sessions.add({
        tokenHash,
        accountId: 'ana',
        openedAt: minutes(-60),
        expiresAt,
      });
    }
    await sessions.deleteExpired(now);

    expect(await sessions.find('old')).toBeUndefined();
    expect(await sessions.find('current')).toBeDefined();
  });

  it('borra los códigos vencidos', async () => {
    const codes = new LoginCodeMemoryRepository(unitOfWork);
    for (const [email, expiresAt] of [
      ['old@example.com', now],
      ['new@example.com', minutes(1)],
    ] as const) {
      await codes.save(
        LoginCode.restore({
          email,
          expiresAt,
          attempts: 0,
          sentAt: [minutes(-10)],
        }),
      );
    }
    await codes.deleteExpired(now);

    expect(await codes.findByEmail('old@example.com')).toBeUndefined();
    expect(await codes.findByEmail('new@example.com')).toBeDefined();
  });

  it('conserva los intentos de contraseña recientes', async () => {
    const attempts = new PasswordAttemptsMemoryRepository(unitOfWork);
    await attempts.save(
      PasswordAttempts.restore({ email: 'old', dates: [minutes(-20)] }),
    );
    await attempts.save(
      PasswordAttempts.restore({
        email: 'recent',
        dates: [minutes(-20), minutes(-1)],
      }),
    );
    await attempts.deleteUnusedSince(minutes(-15));

    expect(await attempts.findByEmail('old')).toBeUndefined();
    expect(await attempts.findByEmail('recent')).toBeDefined();
  });
});
