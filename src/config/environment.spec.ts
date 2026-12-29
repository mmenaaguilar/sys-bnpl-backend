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
});
