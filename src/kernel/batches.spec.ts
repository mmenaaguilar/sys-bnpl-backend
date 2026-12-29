import { type Page, processInBatches } from './batches.js';

describe('processInBatches', () => {
  const keys = Array.from({ length: 250 }, (_, index) =>
    String(index).padStart(3, '0'),
  );
  const find = vi.fn(async ({ after, limit }: Page) =>
    keys.filter((key) => key > after).slice(0, limit),
  );

  beforeEach(() => {
    find.mockClear();
  });

  it('recorre todo una vez, por lotes', async () => {
    const seen: string[] = [];
    await processInBatches(find, async (key) => {
      seen.push(key);
    });

    expect(seen).toEqual(keys);
    expect(find).toHaveBeenCalledTimes(3);
  });

  it('no supera las tareas simultáneas permitidas', async () => {
    let running = 0;
    let highest = 0;
    let done = 0;
    await processInBatches(
      find,
      async () => {
        highest = Math.max(highest, ++running);
        await Promise.resolve();
        running--;
        done++;
      },
      5,
    );

    expect(highest).toBe(5);
    expect(done).toBe(250);
  });

  it('sin nada pendiente solo pregunta una vez', async () => {
    const handle = vi.fn<(key: string) => Promise<void>>();
    const empty = vi.fn(async () => []);
    await processInBatches(empty, handle);

    expect(empty).toHaveBeenCalledTimes(1);
    expect(handle).not.toHaveBeenCalled();
  });
});
