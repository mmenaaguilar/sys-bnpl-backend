import { SecretCipher } from '../../src/infrastructure/adapters/crypto/secret-cipher.js';
import { PostgresDatabase } from '../../src/infrastructure/adapters/postgres/postgres.database.js';
import { MerchantPostgresRepository } from '../../src/modules/merchants/adapters/postgres/merchant-postgres.repository.js';
import type { MerchantData } from '../../src/modules/merchants/domain/merchant/merchant.model.js';
import { Merchant } from '../../src/modules/merchants/domain/merchant/merchant.js';

const data: MerchantData = {
  id: 'store-1',
  ownerId: 'rosa',
  name: 'Café Rosa',
  returnOrigins: ['https://cafe.pe', 'https://www.cafe.pe'],
  webhookUrl: 'https://cafe.pe/avisos',
  webhookSecret: 'firma-secreta',
  keyHash: 'hash-1',
  keyHint: 'abcd',
  status: 'pending',
  company: {
    ruc: '20100070970',
    legalName: 'Café Rosa S.A.C.',
    address: 'Av. Bolognesi 123',
    phone: '952000111',
  },
  createdAt: new Date('2026-01-10T12:00:00Z'),
};

describe('Tiendas en PostgreSQL', () => {
  let database: PostgresDatabase;
  const cipher = new SecretCipher('ab'.repeat(32));
  const repository = (initial: MerchantData[] = []) =>
    new MerchantPostgresRepository(database, cipher, initial);

  beforeEach(() => {
    database = new PostgresDatabase(process.env.DATABASE_URL ?? '');
  });

  afterEach(() => database.onApplicationShutdown());

  it('conserva todo y guarda cifrada la clave de firma', async () => {
    await repository().save(Merchant.restore(data));

    for (const found of [
      await repository().findById('store-1'),
      await repository().findByKeyHash('hash-1'),
      (await repository().findByOwner('rosa'))[0],
      (await repository().findByRuc('20100070970'))[0],
      (await repository().findAll())[0],
    ]) {
      expect(found?.toData()).toEqual(data);
    }
    const rows = await database.query('SELECT * FROM merchants.merchants');
    expect(JSON.stringify(rows)).not.toContain('firma-secreta');
  });

  it('al arrancar renueva las claves de prueba, sin reactivar la tienda', async () => {
    const demo = { ...data, ownerId: undefined, status: 'active' as const };
    await repository([demo]).onModuleInit();
    const merchant = await repository().findById('store-1');
    merchant?.suspend();
    if (merchant) await repository().save(merchant);
    await repository([{ ...demo, keyHash: 'hash-2' }]).onModuleInit();

    expect(await repository().findByKeyHash('hash-1')).toBeUndefined();
    expect((await repository().findByKeyHash('hash-2'))?.toData().status).toBe(
      'suspended',
    );
  });
});
