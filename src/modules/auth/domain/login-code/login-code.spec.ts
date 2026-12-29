import { LoginCode } from './login-code.js';

const rules = {
  validMinutes: 10,
  maxAttempts: 5,
  maxSends: 3,
  sendWindowMinutes: 15,
};
const at = (minutes: number) =>
  new Date(Date.parse('2026-01-10T15:00:00Z') + minutes * 60_000);

describe('LoginCode', () => {
  let code: LoginCode;

  beforeEach(() => {
    code = LoginCode.for('ana@example.com');
    code.issue('hash-1', at(0), rules);
  });

  it('vence a los 10 minutos', () => {
    expect(code.startAttempt(at(9.99), rules)).toBe('hash-1');
    expect(code.startAttempt(at(10), rules)).toBeUndefined();
  });

  it('permite cinco intentos', () => {
    for (let i = 0; i < 5; i += 1) {
      expect(code.startAttempt(at(1), rules)).toBe('hash-1');
    }
    expect(code.startAttempt(at(1), rules)).toBeUndefined();
  });

  it('se usa una sola vez', () => {
    expect(code.use('hash-1')).toBe(true);
    expect(code.use('hash-1')).toBe(false);
    expect(code.startAttempt(at(1), rules)).toBeUndefined();
  });

  it('uno nuevo anula el anterior', () => {
    code.issue('hash-2', at(1), rules);

    expect(code.use('hash-1')).toBe(false);
    expect(code.startAttempt(at(2), rules)).toBe('hash-2');
  });

  it('limita los envíos a tres cada 15 minutos', () => {
    code.issue('hash-2', at(1), rules);
    code.issue('hash-3', at(2), rules);

    expect(() => code.issue('hash-4', at(14), rules)).toThrow('Espera');
    expect(() => code.issue('hash-4', at(15), rules)).not.toThrow();
  });
});
