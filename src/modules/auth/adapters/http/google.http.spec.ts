import { type INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../../../app.module.js';
import { AuthService } from '../../auth.service.js';
import { IDENTITY_PROVIDER } from '../../contracts/identity-provider.interface.js';
import { LOGIN_CODE_SENDER } from '../../contracts/login-code-sender.interface.js';
import { GoogleIdentityProvider } from '../google/google-identity.provider.js';

const NOW = new Date('2026-01-10T15:00:00Z');

describe('Entrar con Google', () => {
  let app: INestApplication<App>;
  let claims: Record<string, unknown>;
  let tokenStatus: number;
  let tokenRequest: URLSearchParams;
  let lastCode: string;

  beforeEach(async () => {
    claims = {};
    tokenStatus = 200;
    const google = new GoogleIdentityProvider({
      clientId: 'cliente',
      clientSecret: 'secreto',
      redirectUri: 'http://localhost:4200/api/auth/google/callback',
      now: () => NOW,
      fetch: async (_url, init) => {
        tokenRequest = new URLSearchParams(String(init?.body));
        const payload = Buffer.from(JSON.stringify(claims));
        return Response.json(
          { id_token: `x.${payload.toString('base64url')}.x` },
          { status: tokenStatus },
        );
      },
    });
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(IDENTITY_PROVIDER)
      .useValue(google)
      .overrideProvider(LOGIN_CODE_SENDER)
      .useValue({
        send: async (_email: string, code: string) => {
          lastCode = code;
        },
      })
      .compile();
    app = module.createNestApplication();
    Logger.overrideLogger(false);
    await app.init();
  });

  afterEach(() => app.close());

  const get = (path: string, cookie = '') =>
    request(app.getHttpServer()).get(path).set('Cookie', cookie);
  const cookieOf = (response: request.Response, name: string) =>
    (response.get('Set-Cookie') ?? [])
      .find((value) => value.startsWith(`${name}=`))
      ?.split(';')[0] ?? '';
  const start = async (returnTo = '/checkout/1') => {
    const response = await get(
      `/auth/google?returnTo=${encodeURIComponent(returnTo)}`,
    ).expect(302);
    const url = new URL(response.get('Location') ?? '');
    claims = {
      iss: 'https://accounts.google.com',
      aud: 'cliente',
      exp: NOW.getTime() / 1000 + 60,
      nonce: url.searchParams.get('nonce'),
      sub: 'google-1',
      email: 'nora@gmail.com',
      email_verified: true,
    };
    return {
      url,
      state: url.searchParams.get('state') ?? '',
      cookie: cookieOf(response, 'sys-bnpl-google'),
    };
  };
  const finish = async (state: string, cookie: string) => {
    const response = await get(
      `/auth/google/callback?code=abc&state=${state}`,
      cookie,
    ).expect(302);
    return {
      page: new URL(response.get('Location') ?? ''),
      session: cookieOf(response, 'sys-bnpl-session'),
    };
  };
  const signIn = async (change: Record<string, unknown> = {}) => {
    const { state, cookie } = await start();
    claims = { ...claims, ...change };
    return finish(state, cookie);
  };
  const me = async (session: string) =>
    (await get('/auth/me', session).expect(200)).body;

  it('va a Google y vuelve con la sesión abierta', async () => {
    const { url, state, cookie } = await start();
    expect(url.host).toBe('accounts.google.com');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');

    const { page, session } = await finish(state, cookie);
    expect(page.href).toBe(
      'http://localhost:4200/login?returnTo=%2Fcheckout%2F1',
    );
    expect(tokenRequest.get('code_verifier')).toBeTruthy();
    expect(await me(session)).toMatchObject({
      email: 'nora@gmail.com',
      role: 'newcomer',
    });
  });

  it('con el mismo correo llega a la misma cuenta que con código', async () => {
    const auth = app.get(AuthService);
    await auth.requestCode('nora@gmail.com');
    const { account } = await auth.signInWithCode('nora@gmail.com', lastCode);

    expect((await me((await signIn()).session)).id).toBe(account.id);
    const renamed = await signIn({ email: 'nueva@gmail.com' });
    expect((await me(renamed.session)).id).toBe(account.id);
  });

  it.each([
    ['para otra aplicación', { aud: 'otra' }],
    ['de otro emisor', { iss: 'https://otra.pe' }],
    ['vencido', { exp: NOW.getTime() / 1000 }],
    ['de otro intento', { nonce: 'otro' }],
  ])('rechaza un token %s', async (_case, change) => {
    const { page, session } = await signIn(change);

    expect(page.searchParams.get('google')).toBe('failed');
    expect(session).toBe('');
  });

  it('no acepta un correo por el que Google no responde', async () => {
    for (const change of [
      { email_verified: false },
      { email: 'nora@empresa.pe' },
    ]) {
      const { page, session } = await signIn(change);
      expect(page.searchParams.get('google')).toBe('unconfirmed');
      expect(session).toBe('');
    }
    const managed = await signIn({
      email: 'nora@empresa.pe',
      hd: 'empresa.pe',
    });
    expect(managed.session).not.toBe('');
  });

  it('exige volver desde el mismo navegador que salió', async () => {
    const { state, cookie } = await start();

    expect((await finish(state, '')).session).toBe('');
    expect((await finish('otro', cookie)).session).toBe('');
  });

  it('si Google falla, vuelve a la página de entrada', async () => {
    tokenStatus = 400;
    const { page, session } = await signIn();

    expect(page.searchParams.get('google')).toBe('failed');
    expect(session).toBe('');
  });

  it.each(['https://otra.pe', '//otra.pe', '/\\otra.pe'])(
    'no vuelve a una página ajena como %s',
    async (returnTo) => {
      const { state, cookie } = await start(returnTo);

      expect((await finish(state, cookie)).page.href).toBe(
        'http://localhost:4200/login?',
      );
    },
  );

  it('se ofrece solo si está configurado', async () => {
    await get('/auth/methods').expect(200, ['code', 'password', 'google']);

    const plain = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const other = plain.createNestApplication<INestApplication<App>>();
    await other.init();
    await request(other.getHttpServer())
      .get('/auth/methods')
      .expect(200, ['code', 'password']);
    await request(other.getHttpServer()).get('/auth/google').expect(404);
    await other.close();
  });
});
