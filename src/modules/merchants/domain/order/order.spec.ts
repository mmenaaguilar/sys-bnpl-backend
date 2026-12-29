import { Money } from '../../../../kernel/money/money.js';
import type { Merchant } from '../merchant/merchant.model.js';
import { InvalidOrderError, InvalidOrderStateError } from './order.errors.js';
import type { NewOrder } from './order.model.js';
import { Order } from './order.js';

const pen = (cents: number) => Money.of(cents, 'PEN');
const createdAt = new Date('2026-01-10T12:00:00Z');

const store: Merchant = {
  id: 'store-1',
  name: 'Tienda',
  returnOrigins: ['https://tienda.pe'],
  webhookUrl: 'https://tienda.pe/webhook',
  webhookSecret: 'secret',
};
const input: NewOrder = {
  merchantOrderId: 'A-1',
  amount: pen(300_00),
  description: 'Zapatillas',
  successUrl: 'https://tienda.pe/ok',
  cancelUrl: 'https://tienda.pe/cancel',
};
const register = (change: Partial<NewOrder> = {}) =>
  Order.register({ ...input, ...change }, store, {
    id: 'order-1',
    commissionPercent: 8,
    createdAt,
  });

describe('Order', () => {
  it.each([
    'https://otra.pe/ok',
    'http://tienda.pe/ok',
    'https://tienda.pe.otra.pe/ok',
    'https://tienda.pe@otra.pe/ok',
    'javascript:alert(1)',
    '/ok',
  ])('rechaza la dirección de retorno %s', (url) => {
    expect(() => register({ successUrl: url })).toThrow(InvalidOrderError);
    expect(() => register({ cancelUrl: url })).toThrow(InvalidOrderError);
  });

  it.each([
    { amount: pen(0) },
    { amount: Money.of(100, 'USD') },
    { merchantOrderId: ' ' },
    { description: '' },
  ])('rechaza un pedido con %o', (change) => {
    expect(() => register(change)).toThrow(InvalidOrderError);
  });

  it('descuenta la comisión del 8 %', () => {
    expect(register().settle('s', 'payment', createdAt)).toMatchObject({
      amount: pen(300_00),
      commission: pen(24_00),
      net: pen(276_00),
    });
  });

  it('devuelve al cliente a la página que corresponde', () => {
    const order = register();
    expect(order.returnUrl).toBe(input.cancelUrl);

    order.approve();
    expect(order.returnUrl).toBe(input.successUrl);

    order.returnPurchase();
    expect(order.returnUrl).toBe(input.cancelUrl);
  });

  it('repetir un cambio no tiene efecto', () => {
    const order = register();

    expect([order.approve(), order.approve()]).toEqual([true, false]);
    expect([order.returnPurchase(), order.returnPurchase()]).toEqual([
      true,
      false,
    ]);
  });

  it('un pedido anulado no se aprueba y uno sin aprobar no se devuelve', () => {
    const order = register();
    expect(() => order.returnPurchase()).toThrow(InvalidOrderStateError);

    order.cancel();
    expect(() => order.approve()).toThrow(InvalidOrderStateError);
  });

  it('un pedido aprobado no se anula', () => {
    const order = register();
    order.approve();

    expect(() => order.cancel()).toThrow(InvalidOrderStateError);
  });

  it('distingue un pedido repetido de uno con otros datos', () => {
    expect(register().hasSameDetails({ ...input })).toBe(true);
    expect(register().hasSameDetails({ ...input, amount: pen(1) })).toBe(false);
  });

  it('se recupera igual a como se guardó', () => {
    const order = register();
    order.approve();

    expect(Order.restore(order.toData()).toData()).toEqual(order.toData());
  });
});
