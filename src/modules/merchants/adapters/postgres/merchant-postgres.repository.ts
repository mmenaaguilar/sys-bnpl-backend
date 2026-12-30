import type { OnModuleInit } from '@nestjs/common';
import type { SecretCipher } from '../../../../infrastructure/adapters/crypto/secret-cipher.js';
import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import { optional } from '../../../../infrastructure/adapters/postgres/rows.js';
import type { MerchantRepository } from '../../contracts/merchant-repository.interface.js';
import type {
  Company,
  MerchantData,
  MerchantStatus,
} from '../../domain/merchant/merchant.model.js';
import { Merchant } from '../../domain/merchant/merchant.js';

interface MerchantRow {
  readonly id: string;
  readonly owner_id: string | null;
  readonly name: string;
  readonly return_origins: string[];
  readonly webhook_url: string;
  readonly encrypted_webhook_secret: string;
  readonly key_hash: string;
  readonly key_hint: string;
  readonly status: MerchantStatus;
  readonly created_at: Date;
  readonly ruc: string | null;
  readonly legal_name: string | null;
  readonly address: string | null;
  readonly phone: string | null;
}

export class MerchantPostgresRepository
  implements MerchantRepository, OnModuleInit
{
  constructor(
    private readonly database: PostgresDatabase,
    private readonly cipher: SecretCipher,
    private readonly initial: readonly MerchantData[] = [],
  ) {}

  /** Pone al día las tiendas de prueba, sin cambiar si están suspendidas. */
  async onModuleInit(): Promise<void> {
    for (const data of this.initial) {
      await this.database.run(async () => {
        const status = (await this.findById(data.id))?.toData().status;
        await this.save(
          Merchant.restore({ ...data, status: status ?? data.status }),
        );
      });
    }
  }

  async save(merchant: Merchant): Promise<void> {
    const data = merchant.toData();
    await this.database.query(
      `INSERT INTO merchants.merchants
         (id, owner_id, name, return_origins, webhook_url,
          encrypted_webhook_secret, key_hash, key_hint, status, created_at,
          ruc, legal_name, address, phone)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       ON CONFLICT (id) DO UPDATE SET
         name = excluded.name,
         return_origins = excluded.return_origins,
         webhook_url = excluded.webhook_url,
         encrypted_webhook_secret = excluded.encrypted_webhook_secret,
         key_hash = excluded.key_hash,
         key_hint = excluded.key_hint,
         status = excluded.status,
         ruc = excluded.ruc,
         legal_name = excluded.legal_name,
         address = excluded.address,
         phone = excluded.phone`,
      [
        data.id,
        data.ownerId,
        data.name,
        data.returnOrigins,
        data.webhookUrl,
        this.cipher.encrypt(data.webhookSecret, data.id),
        data.keyHash,
        data.keyHint,
        data.status,
        data.createdAt,
        data.company?.ruc,
        data.company?.legalName,
        data.company?.address,
        data.company?.phone,
      ],
    );
  }

  async findById(id: string): Promise<Merchant | undefined> {
    return (await this.findWhere('id = $1', id))[0];
  }

  async findByKeyHash(keyHash: string): Promise<Merchant | undefined> {
    return (await this.findWhere('key_hash = $1', keyHash))[0];
  }

  findByOwner(ownerId: string): Promise<Merchant[]> {
    return this.findWhere('owner_id = $1', ownerId);
  }

  findByRuc(ruc: string): Promise<Merchant[]> {
    return this.findWhere('ruc = $1', ruc);
  }

  findAll(): Promise<Merchant[]> {
    return this.findWhere('true');
  }

  private async findWhere(
    condition: string,
    ...values: readonly string[]
  ): Promise<Merchant[]> {
    const rows = await this.database.query<MerchantRow>(
      `SELECT * FROM merchants.merchants WHERE ${condition} ORDER BY sequence`,
      values,
    );
    return rows.map((row) =>
      Merchant.restore({
        id: row.id,
        ownerId: optional(row.owner_id),
        name: row.name,
        returnOrigins: row.return_origins,
        webhookUrl: row.webhook_url,
        webhookSecret: this.cipher.decrypt(
          row.encrypted_webhook_secret,
          row.id,
        ),
        keyHash: row.key_hash,
        keyHint: row.key_hint,
        status: row.status,
        createdAt: row.created_at,
        company: toCompany(row),
      }),
    );
  }
}

function toCompany(row: MerchantRow): Company | undefined {
  const { ruc, legal_name: legalName, address, phone } = row;
  return ruc !== null &&
    legalName !== null &&
    address !== null &&
    phone !== null
    ? { ruc, legalName, address, phone }
    : undefined;
}
