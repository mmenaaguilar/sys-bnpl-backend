import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../config/business-rules.js';
import { environment } from '../../config/environment.js';
import {
  CLOCK,
  type Clock,
} from '../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../infrastructure/contracts/unit-of-work.interface.js';
import {
  MERCHANT_REPOSITORY,
  type MerchantRepository,
} from './contracts/merchant-repository.interface.js';
import {
  MerchantNotFoundError,
  TooManyMerchantsError,
} from './domain/merchant/merchant.errors.js';
import type {
  MerchantKey,
  MerchantSettings,
  MerchantSummary,
} from './domain/merchant/merchant.model.js';
import { Merchant } from './domain/merchant/merchant.js';

const { maxPerOwner } = businessRules.merchant;

/** Las claves nuevas solo se devuelven aquí: después no se pueden consultar. */
export interface MerchantCredentials {
  readonly key: string;
  readonly webhookSecret: string;
}

/** Lo que se guarda de una clave de tienda. */
export const describeKey = (key: string): MerchantKey => ({
  keyHash: createHash('sha256').update(key).digest('hex'),
  keyHint: key.slice(-4),
});

const createSecret = (prefix: string) =>
  `${prefix}_${randomBytes(32).toString('base64url')}`;

/**
 * Alta y ajustes de las tiendas. Para quien no es el dueño, una tienda se
 * comporta como si no existiera.
 */
@Injectable()
export class MerchantAccountsService {
  constructor(
    @Inject(MERCHANT_REPOSITORY)
    private readonly merchants: MerchantRepository,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async register(
    ownerId: string,
    settings: MerchantSettings,
  ): Promise<MerchantCredentials & { readonly merchant: MerchantSummary }> {
    const key = createSecret('bnpl');
    const webhookSecret = createSecret('whsec');
    const merchant = Merchant.register(
      {
        ...settings,
        ...describeKey(key),
        id: randomUUID(),
        ownerId,
        webhookSecret,
        createdAt: this.clock.now(),
      },
      this.policy(),
    );
    await this.unitOfWork.run(async () => {
      const own = await this.merchants.findByOwner(ownerId);
      if (own.length >= maxPerOwner) {
        throw new TooManyMerchantsError(maxPerOwner);
      }
      await this.merchants.save(merchant);
    });
    return { merchant: merchant.summary(), key, webhookSecret };
  }

  async findOwn(ownerId: string): Promise<MerchantSummary[]> {
    const merchants = await this.merchants.findByOwner(ownerId);
    return merchants.map((merchant) => merchant.summary());
  }

  async findAll(): Promise<MerchantSummary[]> {
    const merchants = await this.merchants.findAll();
    return merchants.map((merchant) => merchant.summary());
  }

  update(
    ownerId: string,
    id: string,
    settings: MerchantSettings,
  ): Promise<MerchantSummary> {
    return this.changeOwn(ownerId, id, (merchant) =>
      merchant.update(settings, this.policy()),
    );
  }

  /** La clave anterior deja de servir enseguida. */
  async changeKey(
    ownerId: string,
    id: string,
  ): Promise<Pick<MerchantCredentials, 'key'>> {
    const key = createSecret('bnpl');
    await this.changeOwn(ownerId, id, (merchant) =>
      merchant.changeKey(describeKey(key)),
    );
    return { key };
  }

  async changeWebhookSecret(
    ownerId: string,
    id: string,
  ): Promise<Pick<MerchantCredentials, 'webhookSecret'>> {
    const webhookSecret = createSecret('whsec');
    await this.changeOwn(ownerId, id, (merchant) =>
      merchant.changeWebhookSecret(webhookSecret),
    );
    return { webhookSecret };
  }

  /** La aprueba o la reactiva. Solo para el administrador. */
  activate(id: string): Promise<MerchantSummary> {
    return this.change(id, (merchant) => merchant.activate());
  }

  /** Solo para el administrador. */
  suspend(id: string): Promise<MerchantSummary> {
    return this.change(id, (merchant) => merchant.suspend());
  }

  private changeOwn(
    ownerId: string,
    id: string,
    action: (merchant: Merchant) => void,
  ): Promise<MerchantSummary> {
    return this.change(id, (merchant) => {
      if (!merchant.belongsTo(ownerId)) throw new MerchantNotFoundError();
      action(merchant);
    });
  }

  private change(
    id: string,
    action: (merchant: Merchant) => void,
  ): Promise<MerchantSummary> {
    return this.unitOfWork.run(async () => {
      const merchant = await this.merchants.findById(id);
      if (!merchant) throw new MerchantNotFoundError();
      action(merchant);
      await this.merchants.save(merchant);
      return merchant.summary();
    });
  }

  private policy() {
    return { allowsLocal: environment.isLocal };
  }
}
