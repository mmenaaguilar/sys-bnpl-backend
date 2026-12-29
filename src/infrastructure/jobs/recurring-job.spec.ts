import { Logger } from '@nestjs/common';
import { RecurringJob } from './recurring-job.js';

describe('RecurringJob', () => {
  const work = vi.fn<() => Promise<void>>();
  class TestJob extends RecurringJob {
    protected execute = work;
  }
  let job: TestJob;

  beforeEach(() => {
    vi.useFakeTimers();
    work.mockReset().mockResolvedValue();
    job = new TestJob();
    job.onApplicationBootstrap();
  });

  afterEach(() => {
    job.onModuleDestroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('se ejecuta cada minuto y se detiene al cerrar', async () => {
    await vi.advanceTimersByTimeAsync(120_000);
    job.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(120_000);

    expect(work).toHaveBeenCalledTimes(2);
  });

  it('con otro ritmo empieza al minuto y luego lo respeta', async () => {
    class HourlyJob extends RecurringJob {
      protected override readonly intervalMs = 3_600_000;
      protected execute = hourly;
    }
    const hourly = vi.fn<() => Promise<void>>().mockResolvedValue();
    const slow = new HourlyJob();
    slow.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(hourly).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3_599_999);
    expect(hourly).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(hourly).toHaveBeenCalledTimes(2);
    slow.onModuleDestroy();
  });

  it('no empieza otra vez si la anterior no terminó', async () => {
    work.mockReturnValueOnce(new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(180_000);

    expect(work).toHaveBeenCalledTimes(1);
  });

  it('sigue después de un fallo', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
    work.mockRejectedValueOnce(new Error('fallo'));
    await vi.advanceTimersByTimeAsync(120_000);

    expect(error).toHaveBeenCalledTimes(1);
    expect(work).toHaveBeenCalledTimes(2);
  });
});
