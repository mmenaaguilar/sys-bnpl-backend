import pg from 'pg';
import {
  assertMigrated,
  migrate,
  type Migration,
} from '../../src/infrastructure/adapters/postgres/migrations.js';

const migration = (name: string, sql: string): Migration => ({
  name,
  sql,
  checksum: sql,
});
const first = migration('0001_a.sql', 'CREATE TABLE a (id int)');
const second = migration('0002_b.sql', 'CREATE TABLE b (id int)');

describe('Migraciones', () => {
  let admin: pg.Client;
  let url: string;
  let database: string;

  beforeEach(async () => {
    const own = process.env.DATABASE_URL ?? '';
    database = `${new URL(own).pathname.slice(1)}_migrations`;
    url = new URL(database, own).href;
    admin = new pg.Client({ connectionString: own });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${database}`);
  });

  afterEach(async () => {
    await admin.query(`DROP DATABASE ${database} WITH (FORCE)`);
    await admin.end();
  });

  it('aplica solo lo pendiente, aunque se pida dos veces a la vez', async () => {
    await expect(assertMigrated(url, [first])).rejects.toThrow('0001_a.sql');
    expect(await migrate(url, [first])).toEqual(['0001_a.sql']);

    const results = await Promise.all([
      migrate(url, [first, second]),
      migrate(url, [first, second]),
    ]);
    expect(results.flat()).toEqual(['0002_b.sql']);
    await assertMigrated(url, [first, second]);
  });

  it('una migración que falla no deja nada a medias', async () => {
    const broken = migration('0002_b.sql', `${second.sql}; SELECT 1 / 0`);
    await expect(migrate(url, [first, broken])).rejects.toThrow('0002_b.sql');

    expect(await migrate(url, [first, second])).toEqual(['0002_b.sql']);
  });

  it('rechaza cambiar una migración ya aplicada', async () => {
    await migrate(url, [first]);
    const edited = migration(first.name, 'CREATE TABLE otra (id int)');

    await expect(migrate(url, [edited])).rejects.toThrow('su archivo cambió');
    await expect(migrate(url, [])).rejects.toThrow('desconocida');
  });
});
