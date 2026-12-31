import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../../../app.module.js';
import { CLOCK } from '../../../../infrastructure/contracts/clock.interface.js';
import { AuthService } from '../../auth.service.js';
import { LOGIN_CODE_SENDER } from '../../contracts/login-code-sender.interface.js';

const EMAIL = 'nora@example.com';
const profile = { name: 'Nora Paz', dni: '40000009' };

describe('Rutas de auth', () => {
  let app: INestApplication<App>;
  let now: Date;
  let sent: { email: string; code: string }[];

  beforeEach(async () => {
    vi.stubEnv('ADMIN_EMAIL', 'Jefa@example.com');
    now = new Date('2026-01-10T15:00:00Z');
    sent = [];
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CLOCK)
      .useValue({ now: () => new Date(now) })
      .overrideProvider(LOGIN_CODE_SENDER)
      .useValue({
        send: async (email: string, code: string) => {
          sent.push({ email, code });
        },
      })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await app.close();
  });

  const post = (path: string, body: object = {}, cookie = '') =>
    request(app.getHttpServer()).post(path).set('Cookie', cookie).send(body);
  const get = (path: string, cookie = '') =>
    request(app.getHttpServer()).get(path).set('Cookie', cookie);
  const requestCode = async (email = EMAIL) => {
    await post('/auth/code', { email }).expect(204);
    return sent.at(-1)?.code ?? '';
  };
  const signIn = async (email = EMAIL) => {
    const code = await requestCode(email);
    const response = await post('/auth/session', { email, code }).expect(200);
    const [setCookie = ''] = response.get('Set-Cookie') ?? [];
    return { setCookie, cookie: setCookie.split(';')[0] ?? '', code };
  };
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

  it('entra con el código y completa sus datos una sola vez', async () => {
    const { cookie, setCookie } = await signIn();
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Lax/);

    const me = await get('/auth/me', cookie).expect(200);
    expect(me.body).toMatchObject({ email: EMAIL, role: 'newcomer' });
    await get('/credits', cookie).expect(403);

    await post('/auth/profile', profile, cookie).expect(200);
    const { body } = await get('/auth/me', cookie).expect(200);
    expect(body).toMatchObject({ name: 'Nora Paz', role: 'customer' });
    expect(body).not.toHaveProperty('dni');
    await get('/credits', cookie).expect(200, { credits: [], total: 0 });
    await post('/auth/profile', profile, cookie).expect(403);
  });

  it('volver a entrar lleva a la misma cuenta', async () => {
    const first = await signIn();
    const second = await signIn('  NORA@example.com ');
    const idOf = async (cookie: string) =>
      (await get('/auth/me', cookie)).body.id;

    expect(await idOf(second.cookie)).toBe(await idOf(first.cookie));
    expect(second.cookie).not.toBe(first.cookie);
  });

  it('rechaza un código equivocado, usado, vencido o de otro correo', async () => {
    const code = await requestCode();
    const tryWith = (value: string, email = EMAIL) =>
      post('/auth/session', { email, code: value });

    await tryWith(wrong(code)).expect(422);
    await tryWith(code, 'otra@example.com').expect(422);
    await tryWith(code).expect(200);
    await tryWith(code).expect(422);

    const late = await requestCode();
    now = new Date(now.getTime() + 10 * 60_000);
    await tryWith(late).expect(422);
  });

  it('tras cinco fallos ni el código correcto sirve', async () => {
    const code = await requestCode();
    await Promise.all(
      Array.from({ length: 5 }, () =>
        post('/auth/session', { email: EMAIL, code: wrong(code) }).expect(422),
      ),
    );

    await post('/auth/session', { email: EMAIL, code }).expect(422);
  });

  it('dos usos a la vez del mismo código abren una sola sesión', async () => {
    const code = await requestCode();
    const results = await Promise.all(
      [1, 2].map(() => post('/auth/session', { email: EMAIL, code })),
    );

    expect(results.map(({ status }) => status).toSorted()).toEqual([200, 422]);
  });

  it('limita los códigos enviados a un correo', async () => {
    for (let i = 0; i < 3; i += 1) await requestCode();

    await post('/auth/code', { email: EMAIL }).expect(422);
    await requestCode('otra@example.com');
    expect(sent).toHaveLength(4);
  });

  it('un DNI no puede tener dos cuentas', async () => {
    const first = await signIn();
    await post('/auth/profile', profile, first.cookie).expect(200);
    const second = await signIn('otra@example.com');

    const { body } = await post('/auth/profile', profile, second.cookie).expect(
      422,
    );
    expect(body.error).toBe('DniAlreadyUsedError');
    await get('/credits', second.cookie).expect(403);
  });

  it('cerrar sesión la anula aunque alguien conserve la cookie', async () => {
    const { cookie } = await signIn();
    await post('/auth/sign-out', {}, cookie).expect(204);

    await get('/auth/me', cookie).expect(401);
    await post('/auth/sign-out').expect(204);
  });

  it('una cookie inventada o vencida no identifica a nadie', async () => {
    const { cookie } = await signIn();
    await get('/auth/me', `${cookie}x`).expect(401);
    await get('/auth/me').expect(401);

    now = new Date(now.getTime() + 30 * 24 * 3_600_000);
    await get('/auth/me', cookie).expect(401);
  });

  it('solo el correo configurado administra, y por 8 horas', async () => {
    const admin = await signIn('jefa@example.com');
    const customer = await signIn();
    await post('/auth/profile', profile, customer.cookie).expect(200);

    await get('/credits/portfolio', admin.cookie).expect(200);
    await get('/credits/portfolio', customer.cookie).expect(403);
    await get('/credits', admin.cookie).expect(403);

    now = new Date(now.getTime() + 8 * 3_600_000);
    await get('/credits/portfolio', admin.cookie).expect(401);
    await get('/auth/me', customer.cookie).expect(200);
  });

  it('el administrador compra cuando completa sus datos', async () => {
    const { cookie } = await signIn('jefa@example.com');
    await get('/credits', cookie).expect(403);
    await post('/auth/profile', profile, cookie).expect(200);

    await get('/credits', cookie).expect(200, { credits: [], total: 0 });
    expect((await get('/auth/me', cookie)).body.role).toBe('admin');
  });

  it('una cuenta que ya existía pasa a administrar, y deja de hacerlo', async () => {
    const { cookie } = await signIn();
    await post('/auth/profile', profile, cookie).expect(200);
    const auth = app.get(AuthService);

    vi.stubEnv('ADMIN_EMAIL', EMAIL);
    await auth.syncAdmin();
    await get('/auth/me', cookie).expect(401);
    const admin = await signIn();
    await auth.syncAdmin();
    const { body } = await get('/auth/me', admin.cookie).expect(200);
    expect(body).toMatchObject({ role: 'admin', name: 'Nora Paz' });

    vi.stubEnv('ADMIN_EMAIL', '');
    await auth.syncAdmin();
    await get('/auth/me', admin.cookie).expect(401);
    const customer = await signIn();
    await get('/credits/portfolio', customer.cookie).expect(403);
    await get('/credits', customer.cookie).expect(200);
  });

  it('las tiendas cambian el rol, salvo el de un administrador', async () => {
    const auth = app.get(AuthService);
    const roleAfter = async (email: string) => {
      const { cookie } = await signIn(email);
      const { body } = await get('/auth/me', cookie);
      await auth.changeRole(body.id, 'owner');
      return (await auth.getAccount(body.id))?.role;
    };

    expect(await roleAfter('jefa@example.com')).toBe('admin');
    const { cookie } = await signIn();
    await post('/auth/profile', profile, cookie).expect(200);
    expect(await roleAfter(EMAIL)).toBe('owner');
  });

  it('nadie puede elegir su rol', async () => {
    const { cookie } = await signIn();
    await post('/auth/profile', { ...profile, role: 'admin' }, cookie).expect(
      200,
    );

    expect((await get('/auth/me', cookie)).body.role).toBe('customer');
  });

  it('rechaza peticiones enviadas desde otra web', async () => {
    const { cookie } = await signIn();
    const from = (origin: string) =>
      post('/auth/profile', profile, cookie).set('Origin', origin);

    await from('https://otra.pe').expect(403);
    await post('/auth/sign-out', {}, cookie)
      .set('Origin', 'https://otra.pe')
      .expect(403);
    await from('http://localhost:4200').expect(200);
  });

  describe('contraseña', () => {
    const password = 'cuatro llamas corren';
    const signInWith = (value: string, email = EMAIL) =>
      post('/auth/session', { email, password: value });
    const createCustomer = async () => {
      const session = await signIn();
      await post('/auth/profile', profile, session.cookie).expect(200);
      return session.cookie;
    };
    const createPassword = async () => {
      const cookie = await createCustomer();
      const { body } = await post('/auth/password', { password }, cookie);
      expect(body.hasPassword).toBe(true);
      return cookie;
    };

    it('después de crearla sirve para entrar a la misma cuenta', async () => {
      const cookie = await createPassword();
      const { body } = await signInWith(password).expect(200);

      expect(body.id).toBe((await get('/auth/me', cookie)).body.id);
      expect(JSON.stringify(body)).not.toMatch(/hash"|dni/i);
    });

    it('responde igual a una clave equivocada y a un correo sin cuenta', async () => {
      await createPassword();
      const wrongKey = await signInWith('otra frase larga').expect(422);
      const unknown = await signInWith(password, 'nadie@example.com');
      const withoutPassword = await signInWith('', EMAIL);

      expect(unknown.body).toEqual(wrongKey.body);
      expect(withoutPassword.body).toEqual(wrongKey.body);
    });

    it('tras cinco fallos bloquea la contraseña, pero no el código', async () => {
      await createPassword();
      await Promise.all(
        Array.from({ length: 5 }, () => signInWith('no es esta').expect(422)),
      );

      const { body } = await signInWith(password).expect(422);
      expect(body.error).toBe('TooManyPasswordAttemptsError');
      await signIn();
      now = new Date(now.getTime() + 15 * 60_000);
      await signInWith(password).expect(200);
    });

    it('cambiarla cierra las demás sesiones', async () => {
      const old = await createPassword();
      const { cookie } = await signIn();
      await post(
        '/auth/password',
        { password: 'otra frase bien larga' },
        cookie,
      ).expect(200);

      await get('/auth/me', old).expect(401);
      await get('/auth/me', cookie).expect(200);
      await signInWith(password).expect(422);
      await signInWith('otra frase bien larga').expect(200);
    });

    it('solo se cambia poco después de entrar', async () => {
      const cookie = await createCustomer();
      now = new Date(now.getTime() + 15 * 60_000);

      const { body } = await post(
        '/auth/password',
        { password },
        cookie,
      ).expect(422);
      expect(body.error).toBe('RecentSignInRequiredError');
    });

    it('exige una cuenta completa y una contraseña segura', async () => {
      const { cookie } = await signIn();
      await post('/auth/password', { password }, cookie).expect(403);
      await post('/auth/password', { password }).expect(401);

      await post('/auth/profile', profile, cookie).expect(200);
      await post('/auth/password', { password: 'corta' }, cookie).expect(422);
    });
  });

  it('rechaza datos con otra forma', async () => {
    await post('/auth/code').expect(400);
    await post('/auth/code', { email: ['a@b.pe'] }).expect(400);
    await post('/auth/code', { email: 'no-es-correo' }).expect(422);
  });
});

describe('Arranque de auth', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(['production', ''])(
    'con NODE_ENV="%s" no arranca sin un envío real de códigos',
    async (environment) => {
      vi.stubEnv('NODE_ENV', environment);

      await expect(
        Test.createTestingModule({ imports: [AppModule] }).compile(),
      ).rejects.toThrow('NODE_ENV');
    },
  );
});
