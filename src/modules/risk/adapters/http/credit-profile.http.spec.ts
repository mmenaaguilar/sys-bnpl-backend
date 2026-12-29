import request from 'supertest';
import { createCredits, STORE } from '../../../../../test/credits.fixture.js';
import { RiskService } from '../../risk.service.js';

describe('Ruta del perfil crediticio', () => {
  let t: Awaited<ReturnType<typeof createCredits>>;

  beforeEach(async () => {
    t = await createCredits();
  });

  afterEach(() => t.close());

  const get = (id: string, role = 'customer') =>
    request(t.app.getHttpServer())
      .get('/credit-profile')
      .set({ 'x-user-id': id, 'x-user-role': role });

  it('cada cliente ve solo sus puntos', async () => {
    const { creditId } = await t.requestCredit('ana', 200_00);
    await t.app.get(RiskService).recordLatePayment('luis', 'credit-luis', [2]);

    const ana = await get('ana').expect(200);
    expect(ana.body).toMatchObject({
      points: 0,
      minimumPurchase: { cents: 100_00, currency: 'PEN' },
      creditLimit: { cents: 300_00, currency: 'PEN' },
      availableLimit: { cents: 100_00 },
      activePurchases: 1,
      maxActivePurchases: 1,
      restriction: 'too-many-active-purchases',
      nextLimitLevel: { missingPoints: 40, missingDays: 60 },
      movements: [],
    });
    expect(JSON.stringify(ana.body)).not.toContain('credit-luis');
    const luis = await get('luis').expect(200);
    expect(luis.body.movements).toHaveLength(1);
    expect(JSON.stringify(luis.body)).not.toContain(creditId);
  });

  it('ni las tiendas ni quien no se identifica lo ven', async () => {
    await get(STORE, 'merchant').expect(403);
    await request(t.app.getHttpServer()).get('/credit-profile').expect(401);
  });
});
