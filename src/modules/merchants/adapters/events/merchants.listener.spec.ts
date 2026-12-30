import { MemoryEventBus } from '../../../../infrastructure/adapters/memory.event-bus.js';
import { MemoryUnitOfWork } from '../../../../infrastructure/adapters/memory.unit-of-work.js';
import { NOTICE_READY } from '../../domain/notice/notice.events.js';
import type { MerchantAccountsService } from '../../merchant-accounts.service.js';
import type { MerchantsService } from '../../merchants.service.js';
import { MerchantsJobs } from '../jobs/merchants.jobs.js';
import { MerchantsListener } from './merchants.listener.js';

describe('MerchantsListener', () => {
  const setup = () => {
    const pending: (() => void)[] = [];
    const sendPendingNotices = vi.fn(
      () => new Promise<void>((resolve) => pending.push(resolve)),
    );
    const unitOfWork = new MemoryUnitOfWork();
    const events = new MemoryEventBus(unitOfWork);
    const jobs = new MerchantsJobs({
      sendPendingNotices,
    } as unknown as MerchantsService);
    const refreshRole = vi.fn(async () => undefined);
    const accounts = { refreshRole } as unknown as MerchantAccountsService;
    new MerchantsListener(events, jobs, accounts).onModuleInit();
    return {
      unitOfWork,
      jobs,
      sendPendingNotices,
      finishSending: () => pending.shift()?.(),
      publish: () =>
        events.publish({ name: NOTICE_READY, occurredAt: new Date() }),
    };
  };

  it('envía al momento, aunque la tienda no haya respondido', async () => {
    const { publish, sendPendingNotices } = setup();
    await publish();

    expect(sendPendingNotices).toHaveBeenCalledTimes(1);
  });

  it('nunca hace dos envíos a la vez y atiende lo que llegó en medio', async () => {
    const { publish, jobs, sendPendingNotices, finishSending } = setup();
    await publish();
    await publish();
    await publish();
    await jobs.run();
    expect(sendPendingNotices).toHaveBeenCalledTimes(1);

    finishSending();
    await vi.waitFor(() => expect(sendPendingNotices).toHaveBeenCalledTimes(2));
    finishSending();
    await new Promise((resolve) => setImmediate(resolve));
    expect(sendPendingNotices).toHaveBeenCalledTimes(2);
  });

  it('no envía nada si la operación falla', async () => {
    const { publish, unitOfWork, sendPendingNotices } = setup();
    const operation = unitOfWork.run(async () => {
      await publish();
      throw new Error('falló');
    });

    await expect(operation).rejects.toThrow('falló');
    expect(sendPendingNotices).not.toHaveBeenCalled();
  });
});
