import { Account } from './account.js';

const create = (role: 'customer' | 'admin' = 'customer') =>
  Account.create({
    id: 'account-1',
    email: ' Ana@Example.com ',
    role,
    createdAt: new Date('2026-01-10T15:00:00Z'),
  });

describe('Account', () => {
  it('guarda el correo sin espacios ni mayúsculas', () => {
    expect(create().summary().email).toBe('ana@example.com');
  });

  it.each(['', 'ana', 'ana@', 'ana@example', 'a na@example.com'])(
    'rechaza el correo "%s"',
    (email) => {
      expect(() => Account.normalizeEmail(email)).toThrow('correo válido');
    },
  );

  it('es cliente solo cuando completa sus datos', () => {
    const account = create();
    expect(account.summary().role).toBe('newcomer');

    account.completeProfile({ name: '  Ana   Quispe ', dni: '40000001' });

    expect(account.summary()).toEqual({
      id: 'account-1',
      email: 'ana@example.com',
      name: 'Ana Quispe',
      role: 'customer',
      hasPassword: false,
    });
  });

  it('un administrador no necesita completar datos', () => {
    expect(create('admin').summary().role).toBe('admin');
  });

  it.each([
    { name: ' ', dni: '40000001' },
    { name: 'Ana', dni: '4000000' },
    { name: 'Ana', dni: '4000000a' },
  ])('rechaza los datos %o', (profile) => {
    expect(() => create().completeProfile(profile)).toThrow();
  });

  it.each(['corta', 'x'.repeat(129), 'aaaabbbbaaaa', 'soy ana@example.com'])(
    'rechaza la contraseña "%s"',
    (password) => {
      expect(() =>
        create().assertStrongPassword(password, {
          minLength: 12,
          maxLength: 128,
        }),
      ).toThrow();
    },
  );

  it('muestra que tiene contraseña, nunca su hash', () => {
    const account = create();
    account.changePassword('hash-secreto');

    expect(account.summary().hasPassword).toBe(true);
    expect(JSON.stringify(account.summary())).not.toContain('hash-secreto');
  });

  it('enlaza un solo Google, y solo si responde por el correo', () => {
    const identity = {
      subject: 'google-1',
      email: 'Ana@example.com',
      ownsEmail: true,
    };
    const account = create();
    const link = (change: Partial<typeof identity>) => () =>
      account.linkGoogle({ ...identity, ...change });

    expect(link({ ownsEmail: false })).toThrow('confirmar');
    expect(link({ email: 'otra@example.com' })).toThrow('confirmar');
    expect(link({})).not.toThrow();
    expect(link({})).not.toThrow();
    expect(link({ subject: 'google-2' })).toThrow('confirmar');
  });

  it('no permite cambiar el DNI', () => {
    const account = create();
    account.completeProfile({ name: 'Ana', dni: '40000001' });

    expect(() =>
      account.completeProfile({ name: 'Ana', dni: '40000002' }),
    ).toThrow('ya están completos');
  });
});
