import {
  InvalidCompanyError,
  InvalidMerchantError,
  MerchantClosedError,
  MerchantNotActiveError,
  MissingCompanyError,
  OwnMerchantPurchaseError,
} from './merchant.errors.js';
import type { Company, NewMerchant } from './merchant.model.js';
import { Merchant } from './merchant.js';

const company = {
  ruc: '20100070970',
  legalName: 'Café Rosa S.A.C.',
  address: 'Av. Bolognesi 123',
  phone: '952000111',
};
const input: NewMerchant & { company: Company } = {
  company,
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

  it('sin los datos de la empresa no se aprueba, salvo las de prueba', () => {
    const data = { ...register().toData(), company: undefined };
    const merchant = Merchant.restore(data);
    expect(() => merchant.activate()).toThrow(MissingCompanyError);

    merchant.updateCompany(company);
    expect(() => merchant.activate()).not.toThrow();
    const demo = Merchant.restore({ ...data, ownerId: undefined });
    expect(() => demo.activate()).not.toThrow();
  });

  it('aprobada, solo cambia la dirección y el teléfono de la empresa', () => {
    const merchant = register();
    merchant.updateCompany({ ...company, ruc: '20131312955' });
    merchant.updateCompany(company);
    merchant.activate();
    merchant.updateCompany({ ...company, phone: '052111222' });

    expect(merchant.toData().company?.phone).toBe('052111222');
    expect(() =>
      merchant.updateCompany({ ...company, ruc: '20131312955' }),
    ).toThrow(InvalidCompanyError);
  });

  it('desvinculada no vende, no cambia ni vuelve a activarse', () => {
    const merchant = register();
    merchant.activate();
    merchant.close();

    expect(() => merchant.assertCanSell()).toThrow(MerchantNotActiveError);
    for (const action of [
      () => merchant.activate(),
      () => merchant.suspend(),
      () => merchant.update(input, production),
      () => merchant.updateCompany(company),
      () => merchant.changeKey({ keyHash: 'x', keyHint: 'x' }),
      () => merchant.changeWebhookSecret('x'),
    ]) {
      expect(action).toThrow(MerchantClosedError);
    }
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

  it('se registra sin direcciones, pero al editar exige las dos', () => {
    const empty = { returnOrigins: [], webhookUrl: '' };
    const merchant = register(empty);
    expect(merchant.toData()).toMatchObject({ name: 'Café Rosa', ...empty });
    expect(() => register({ ...empty, name: ' ' })).toThrow(
      InvalidMerchantError,
    );
    expect(() => register({ webhookUrl: '' })).toThrow(InvalidMerchantError);
    expect(() =>
      merchant.update({ name: 'Café Rosa', ...empty }, production),
    ).toThrow(InvalidMerchantError);

    merchant.update(input, production);
    expect(merchant.toData().returnOrigins).toEqual(['https://cafe.pe']);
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
