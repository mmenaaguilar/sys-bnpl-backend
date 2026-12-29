import { Logger } from '@nestjs/common';
import type { DomainEvent } from '../../kernel/domain-event.js';
import { MemoryEventBus } from './memory.event-bus.js';
import { MemoryUnitOfWork } from './memory.unit-of-work.js';

const event: DomainEvent = {
  name: 'SomethingHappened',
  occurredAt: new Date(),
};

describe('MemoryEventBus', () => {
  let unitOfWork: MemoryUnitOfWork;
  let bus: MemoryEventBus;

  beforeEach(() => {
    unitOfWork = new MemoryUnitOfWork();
    bus = new MemoryEventBus(unitOfWork);
  });

  it('entrega el evento solo a quienes escuchan ese nombre', async () => {
    const listener = vi.fn(async () => {});
    const other = vi.fn(async () => {});
    bus.subscribe(event.name, listener);
    bus.subscribe('OtherEvent', other);

    await bus.publish(event);

    expect(listener).toHaveBeenCalledExactlyOnceWith(event);
    expect(other).not.toHaveBeenCalled();
  });

  it('espera a que termine la unidad de trabajo', async () => {
    const listener = vi.fn(async () => {});
    bus.subscribe(event.name, listener);

    await unitOfWork.run(async () => {
      await bus.publish(event);
      expect(listener).not.toHaveBeenCalled();
    });

    expect(listener).toHaveBeenCalledOnce();
  });

  it('descarta el evento si la unidad de trabajo falla', async () => {
    const listener = vi.fn(async () => {});
    bus.subscribe(event.name, listener);

    await expect(
      unitOfWork.run(async () => {
        await bus.publish(event);
        throw new Error('fallo');
      }),
    ).rejects.toThrow('fallo');

    expect(listener).not.toHaveBeenCalled();
  });

  it('un oyente puede abrir su propia unidad de trabajo', async () => {
    const work = vi.fn(async () => {});
    bus.subscribe(event.name, () => unitOfWork.run(work));

    await unitOfWork.run(() => bus.publish(event));

    expect(work).toHaveBeenCalledOnce();
  });

  it('el fallo de un oyente se registra y no detiene a los demás', async () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
    const listener = vi.fn(async () => {});
    bus.subscribe(event.name, () => Promise.reject(new Error('fallo')));
    bus.subscribe(event.name, listener);

    await bus.publish(event);

    expect(listener).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});
