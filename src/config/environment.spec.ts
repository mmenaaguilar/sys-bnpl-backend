import { environment } from './environment.js';

describe('environment', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [undefined, 'http://localhost:4200'],
    ['', 'http://localhost:4200'],
    ['https://bnpl.pe/', 'https://bnpl.pe'],
  ])('con FRONT_URL=%s usa %s', (value, expected) => {
    vi.stubEnv('FRONT_URL', value);

    expect(environment.frontUrl).toBe(expected);
  });

  it('solo busca tiendas en esta computadora al desarrollar', () => {
    vi.stubEnv('LOCAL_STORES_HOST', 'host.docker.internal');
    vi.stubEnv('NODE_ENV', 'development');
    expect(environment.localStoresHost).toBe('host.docker.internal');

    vi.stubEnv('NODE_ENV', 'production');
    expect(environment.localStoresHost).toBeUndefined();
  });

  it('activa Mercado Pago solo con su clave y el correo', () => {
    vi.stubEnv('MERCADO_PAGO_ACCESS_TOKEN', 'token');
    vi.stubEnv('MERCADO_PAGO_PAYER_EMAIL', '');
    expect(environment.mercadoPago).toBeUndefined();

    vi.stubEnv('MERCADO_PAGO_PAYER_EMAIL', 'comprador@example.com');
    expect(environment.mercadoPago).toMatchObject({ accessToken: 'token' });
  });
});
