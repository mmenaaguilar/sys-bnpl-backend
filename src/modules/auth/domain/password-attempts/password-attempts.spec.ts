import { PasswordAttempts } from './password-attempts.js';

const rules = { maxAttempts: 2, windowMinutes: 15 };
const at = (minutes: number) =>
  new Date(Date.parse('2026-01-10T15:00:00Z') + minutes * 60_000);

describe('PasswordAttempts', () => {
  it('bloquea al superar el máximo y se libera con el tiempo', () => {
    const attempts = PasswordAttempts.for('ana@example.com');
    attempts.start(at(0), rules);
    attempts.start(at(1), rules);

    expect(() => attempts.start(at(14), rules)).toThrow('Demasiados intentos');
    expect(() => attempts.start(at(15), rules)).not.toThrow();
  });

  it('un acierto borra los fallos anteriores', () => {
    const attempts = PasswordAttempts.for('ana@example.com');
    attempts.start(at(0), rules);
    attempts.start(at(1), rules);
    attempts.clear();

    expect(() => attempts.start(at(2), rules)).not.toThrow();
  });
});
