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
