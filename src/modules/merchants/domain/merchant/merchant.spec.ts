import {
  InvalidMerchantError,
  MerchantNotActiveError,
  OwnMerchantPurchaseError,
} from './merchant.errors.js';
import type { NewMerchant } from './merchant.model.js';
import { Merchant } from './merchant.js';

const input: NewMerchant = {
  id: 'store-1',
  ownerId: 'rosa',
  name: '  Café   Rosa ',
  returnOrigins: ['https://cafe.pe/', 'https://CAFE.pe'],
  webhookUrl: 'https://cafe.pe/avisos?x=1#y',
  webhookSecret: 'secret',
  keyHash: 'hash',
  keyHint: 'abcd',
  createdAt: new Date('2026-01-10T12:00:00Z'),
};
const production = { allowsLocal: false };
const register = (changes: Partial<NewMerchant> = {}, policy = production) =>
  Merchant.register({ ...input, ...changes }, policy);

describe('Merchant', () => {
  it('limpia los datos y espera aprobación', () => {
    expect(register().toData()).toMatchObject({
      name: 'Café Rosa',
      returnOrigins: ['https://cafe.pe'],
      webhookUrl: 'https://cafe.pe/avisos?x=1',
      status: 'pending',
    });
  });

  it('solo vende activa, y nunca a su dueño', () => {
    const merchant = register();
    expect(() => merchant.assertCanSell()).toThrow(MerchantNotActiveError);

    merchant.activate();
    expect(() => merchant.assertCanSellTo('ana')).not.toThrow();
    expect(() => merchant.assertCanSellTo('rosa')).toThrow(
      OwnMerchantPurchaseError,
    );

    merchant.suspend();
    expect(() => merchant.assertCanSellTo('ana')).toThrow(
      MerchantNotActiveError,
    );
  });

  it('el resumen no incluye claves', () => {
    const summary = register().summary();

    expect(summary).toMatchObject({ id: 'store-1', keyHint: 'abcd' });
    expect(JSON.stringify(summary)).not.toMatch(/secret|hash/i);
  });

  it.each([
    'http://cafe.pe',
    'https://localhost',
    'https://127.0.0.1',
    'https://10.0.0.5',
    'https://2130706433',
    'https://[::1]',
    'https://servidor',
    'https://base.internal',
    'https://user:pass@cafe.pe',
    'ftp://cafe.pe',
    'javascript:alert(1)',
    'cafe.pe',
  ])('no acepta la dirección %s', (address) => {
    expect(() => register({ returnOrigins: [address] })).toThrow(
      InvalidMerchantError,
    );
    expect(() => register({ webhookUrl: address })).toThrow(
      InvalidMerchantError,
    );
  });

  it('en desarrollo acepta localhost, pero no otra red interna', () => {
    const local = { allowsLocal: true };
    const webhookUrl = 'http://localhost:4300/avisos';

    expect(register({ webhookUrl }, local).toData().webhookUrl).toBe(
      webhookUrl,
    );
    expect(() =>
      register({ webhookUrl: 'http://192.168.0.1/avisos' }, local),
    ).toThrow(InvalidMerchantError);
  });

  it('exige nombre y de 1 a 5 sitios, sin página', () => {
    const many = [1, 2, 3, 4, 5, 6].map((n) => `https://t${n}.pe`);
    for (const changes of [
      { name: '  ' },
      { name: 'x'.repeat(61) },
      { returnOrigins: [] },
      { returnOrigins: many },
      { returnOrigins: ['https://cafe.pe/gracias'] },
    ]) {
      expect(() => register(changes)).toThrow(InvalidMerchantError);
    }
  });

  it('un cambio inválido no modifica nada', () => {
    const merchant = register();
    const before = merchant.toData();

    expect(() =>
      merchant.update({ ...input, webhookUrl: 'http://x' }, production),
    ).toThrow(InvalidMerchantError);
    expect(merchant.toData()).toEqual(before);
  });
});
