import { MemoryUnitOfWork } from './memory.unit-of-work.js';

describe('MemoryUnitOfWork', () => {
  let unitOfWork: MemoryUnitOfWork;
  let data: Map<string, number>;

  const write = (key: string, value: number) => {
    const previous = data.get(key);
    unitOfWork.onRollback(() =>
      previous === undefined ? data.delete(key) : data.set(key, previous),
    );
    data.set(key, value);
  };

  beforeEach(() => {
    unitOfWork = new MemoryUnitOfWork();
    data = new Map([['a', 1]]);
  });

  it('conserva los cambios cuando todo sale bien', async () => {
    const result = await unitOfWork.run(async () => {
      write('a', 2);
      return 'ok';
    });

    expect(result).toBe('ok');
    expect(data.get('a')).toBe(2);
  });

  it('deshace todos los cambios si algo falla', async () => {
    const failing = unitOfWork.run(async () => {
      write('a', 2);
      write('a', 3);
      write('b', 1);
      throw new Error('fallo');
    });

    await expect(failing).rejects.toThrow('fallo');
    expect([...data]).toEqual([['a', 1]]);
  });

  it('una unidad anidada se deshace junto con la exterior', async () => {
    const failing = unitOfWork.run(async () => {
      await unitOfWork.run(async () => write('a', 2));
      throw new Error('fallo');
    });

    await expect(failing).rejects.toThrow('fallo');
    expect(data.get('a')).toBe(1);
  });

  it('no mezcla unidades simultáneas', async () => {
    const increment = () =>
      unitOfWork.run(async () => {
        const value = data.get('a') ?? 0;
        await new Promise((resolve) => setImmediate(resolve));
        write('a', value + 1);
      });

    await Promise.all([increment(), increment(), increment()]);

    expect(data.get('a')).toBe(4);
  });

  it('sigue funcionando después de un fallo', async () => {
    await expect(
      unitOfWork.run(() => Promise.reject(new Error('fallo'))),
    ).rejects.toThrow('fallo');

    await unitOfWork.run(async () => write('a', 5));
    expect(data.get('a')).toBe(5);
  });
});
