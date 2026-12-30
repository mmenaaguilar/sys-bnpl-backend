import { describeKey } from '../merchant-accounts.service.js';
import { readDemoMerchants } from './demo-merchants.js';

describe('readDemoMerchants', () => {
  beforeEach(() => {
    for (const prefix of ['DEMO_MERCHANT', 'DEMO_MERCHANT_2']) {
      for (const name of ['KEY', 'WEBHOOK_SECRET', 'URL']) {
        vi.stubEnv(`${prefix}_${name}`, '');
      }
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('no crea una tienda si le falta una clave', () => {
    vi.stubEnv('DEMO_MERCHANT_KEY', 'key-1');

    expect(readDemoMerchants()).toEqual([]);
  });

  it('cada tienda tiene su clave, su secreto y su dirección', () => {
    vi.stubEnv('DEMO_MERCHANT_KEY', 'key-1');
    vi.stubEnv('DEMO_MERCHANT_WEBHOOK_SECRET', 'secret-1');
    vi.stubEnv('DEMO_MERCHANT_2_KEY', 'key-2');
    vi.stubEnv('DEMO_MERCHANT_2_WEBHOOK_SECRET', 'secret-2');

    expect(readDemoMerchants()).toMatchObject([
      {
        ...describeKey('key-1'),
        id: 'demo-store',
        returnOrigins: ['http://localhost:4300'],
        webhookSecret: 'secret-1',
      },
      {
        ...describeKey('key-2'),
        id: 'demo-store-2',
        returnOrigins: ['http://localhost:4301'],
        webhookSecret: 'secret-2',
      },
    ]);
  });
});
