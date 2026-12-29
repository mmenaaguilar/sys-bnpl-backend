import type { ProcessRefunds } from '../../use-cases/process-refunds/process-refunds.js';
import type { VerifyPendingAttempts } from '../../use-cases/verify-pending-attempts/verify-pending-attempts.js';
import { PaymentsJobs } from './payments.jobs.js';

describe('PaymentsJobs', () => {
  const verify = vi.fn<() => Promise<void>>();
  const refund = vi.fn<() => Promise<void>>();
  const jobs = new PaymentsJobs(
    { execute: verify } as unknown as VerifyPendingAttempts,
    { execute: refund } as unknown as ProcessRefunds,
  );

  beforeEach(() => {
    vi.useFakeTimers();
    verify.mockReset().mockResolvedValue();
    refund.mockReset().mockResolvedValue();
    jobs.onApplicationBootstrap();
  });

  afterEach(() => {
    jobs.onModuleDestroy();
    vi.useRealTimers();
  });

  it('se ejecuta cada minuto y se detiene al cerrar', async () => {
    await vi.advanceTimersByTimeAsync(120_000);
    expect(refund).toHaveBeenCalledTimes(2);

    jobs.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(refund).toHaveBeenCalledTimes(2);
  });

  it('no empieza otra vez si la anterior no terminó', async () => {
    let finish = () => {};
    verify.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await vi.advanceTimersByTimeAsync(180_000);
    expect(verify).toHaveBeenCalledTimes(1);

    finish();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(verify).toHaveBeenCalledTimes(2);
  });
});
