import { PostgresDatabase } from '../../src/infrastructure/adapters/postgres/postgres.database.js';

describe('PostgresDatabase', () => {
  let database: PostgresDatabase;

  const read = async () =>
    (await database.query<{ value: number }>('SELECT value FROM counter'))[0]
      ?.value;
  const write = (value: number) =>
    database.query('UPDATE counter SET value = $1', [value]);

  beforeEach(async () => {
    database = new PostgresDatabase(process.env.DATABASE_URL ?? '');
    await database.query('CREATE TABLE counter (value bigint NOT NULL)');
    await database.query('INSERT INTO counter VALUES (1)');
  });

  afterEach(async () => {
    await database.query('DROP TABLE counter');
    await database.onApplicationShutdown();
  });

  it('guarda todo si sale bien y nada si falla', async () => {
    await database.run(async () => {
      await write(2);
    });
    expect(await read()).toBe(2);

    const failing = database.run(async () => {
      await database.run(() => write(3));
      throw new Error('fallo');
    });
    await expect(failing).rejects.toThrow('fallo');
    expect(await read()).toBe(2);
  });

  it('dos unidades que chocan no pierden cambios', async () => {
    const increment = () =>
      database.run(async () => {
        await write(((await read()) ?? 0) + 1);
      });
    await Promise.all(Array.from({ length: 5 }, increment));

    expect(await read()).toBe(6);
  });

  it('lo que espera al final ocurre una vez, y solo si se guardó', async () => {
    const action = vi.fn(async () => undefined);
    let tries = 0;
    await database.run(async () => {
      await database.afterCommit(action);
      tries += 1;
      await read();
      if (tries === 1) {
        await database.query(
          `DO $$ BEGIN RAISE EXCEPTION 'choque' USING ERRCODE = '40001'; END $$`,
        );
      }
      expect(action).not.toHaveBeenCalled();
    });
    expect(tries).toBe(2);
    expect(action).toHaveBeenCalledTimes(1);

    const failing = database.run(async () => {
      await database.afterCommit(action);
      throw new Error('fallo');
    });
    await expect(failing).rejects.toThrow('fallo');
    expect(action).toHaveBeenCalledTimes(1);
  });
});
