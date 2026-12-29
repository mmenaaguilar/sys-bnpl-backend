import { Notice } from './notice.js';

const start = new Date('2026-01-10T12:00:00Z');
const after = (minutes: number) => new Date(start.getTime() + minutes * 60_000);

const create = () =>
  Notice.create({
    id: 'notice-1',
    merchantId: 'store-1',
    orderId: 'order-1',
    merchantOrderId: 'A-1',
    type: 'order.approved',
    createdAt: start,
  });

describe('Notice', () => {
  it('se envía enseguida y una sola vez', () => {
    const notice = create();
    expect(notice.isDue(start, 10)).toBe(true);

    notice.markDelivered(start);
    expect(notice.isDue(after(60), 10)).toBe(false);
  });

  it('espera cada vez más entre intentos, hasta una hora', () => {
    const notice = create();
    const waits = Array.from({ length: 8 }, () => {
      notice.markFailed(start);
      return (
        (notice.toData().nextAttemptAt.getTime() - start.getTime()) / 60_000
      );
    });

    expect(waits).toEqual([1, 2, 4, 8, 16, 32, 60, 60]);
    expect(notice.isDue(after(59), 10)).toBe(false);
    expect(notice.isDue(after(60), 10)).toBe(true);
  });

  it('se detiene al llegar al máximo de fallos', () => {
    const notice = create();
    notice.markFailed(start);
    notice.markFailed(start);

    expect(notice.isDue(after(60), 2)).toBe(false);
  });
});
