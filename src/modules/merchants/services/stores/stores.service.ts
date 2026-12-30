import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import { environment } from '../../../../config/environment.js';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import { AuthService } from '../../../auth/index.js';
import {
  MERCHANT_REPOSITORY,
  type MerchantRepository,
} from '../../contracts/merchant-repository.interface.js';
import {
  TEAM_REPOSITORY,
  type TeamRepository,
} from '../../contracts/team-repository.interface.js';
import { dniOf } from '../../domain/merchant/company.js';
import {
  MerchantNotFoundError,
  RucAlreadyUsedError,
  RucOwnerError,
  TooManyMerchantsError,
} from '../../domain/merchant/merchant.errors.js';
import type {
  Company,
  ManagedMerchant,
  MerchantKey,
  MerchantSettings,
  MerchantSummary,
} from '../../domain/merchant/merchant.model.js';
import { Merchant } from '../../domain/merchant/merchant.js';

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
 * Alta y ajustes de las tiendas. Para quien no la maneja, una tienda se
 * comporta como si no existiera.
 */
@Injectable()
export class StoresService {
  constructor(
    @Inject(MERCHANT_REPOSITORY)
    private readonly merchants: MerchantRepository,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly auth: AuthService,
    @Inject(TEAM_REPOSITORY) private readonly team: TeamRepository,
  ) {}

  /** Con su primera tienda, un cliente pasa a ser dueño. */
  async register(
    ownerId: string,
    settings: MerchantSettings & { readonly company: Company },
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
      if (own.filter(({ isClosed }) => !isClosed).length >= maxPerOwner) {
        throw new TooManyMerchantsError(maxPerOwner);
      }
      await this.assertOwnRuc(ownerId, merchant);
      await this.merchants.save(merchant);
      await this.refreshRole(ownerId);
    });
    return { merchant: merchant.summary(), key, webhookSecret };
  }

  /** Las propias y después aquellas en las que colabora. */
  async findManagedBy(accountId: string): Promise<ManagedMerchant[]> {
    const own = await this.merchants.findByOwner(accountId);
    const result: ManagedMerchant[] = own.map((merchant) => ({
      ...merchant.summary(),
      access: 'owner',
    }));
    for (const id of await this.team.findMerchantIds(accountId)) {
      const merchant = await this.merchants.findById(id);
      if (!merchant) continue;
      result.push({ ...merchant.summary(), access: 'collaborator' });
    }
    return result;
  }

  /** Una tienda que maneja como dueño o como colaborador. */
  async findManaged(accountId: string, id: string): Promise<Merchant> {
    const merchant = await this.merchants.findById(id);
    const canManage =
      merchant?.belongsTo(accountId) ||
      (await this.team.isCollaborator(id, accountId));
    if (!merchant || !canManage) throw new MerchantNotFoundError();
    return merchant;
  }

  async findOwned(ownerId: string, id: string): Promise<Merchant> {
    const merchant = await this.merchants.findById(id);
    if (!merchant?.belongsTo(ownerId)) throw new MerchantNotFoundError();
    return merchant;
  }

  async findAll(): Promise<MerchantSummary[]> {
    const merchants = await this.merchants.findAll();
    return merchants.map((merchant) => merchant.summary());
  }

  /** También puede hacerlo un colaborador. */
  update(
    accountId: string,
    id: string,
    settings: MerchantSettings,
  ): Promise<MerchantSummary> {
    return this.change(id, async (merchant) => {
      await this.findManaged(accountId, id);
      merchant.update(settings, this.policy());
    });
  }

  updateCompany(
    ownerId: string,
    id: string,
    company: Company,
  ): Promise<MerchantSummary> {
    return this.changeOwn(ownerId, id, (merchant) => {
      merchant.updateCompany(company);
      return this.assertOwnRuc(ownerId, merchant);
    });
  }

  /** La desvincula para siempre, sin borrar sus ventas. */
  close(ownerId: string, id: string): Promise<MerchantSummary> {
    return this.changeOwn(ownerId, id, (merchant) => merchant.close());
  }

  /** Ajusta el rol de una cuenta a las tiendas que tiene. */
  async refreshRole(accountId: string): Promise<void> {
    const own = await this.merchants.findByOwner(accountId);
    const shared = await this.team.findMerchantIds(accountId);
    const role = shared.length > 0 ? 'collaborator' : 'customer';
    await this.auth.changeRole(accountId, own.length > 0 ? 'owner' : role);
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
    return this.change(id, async (merchant) => {
      await this.assertFreeRuc(merchant);
      merchant.activate();
    });
  }

  /** Solo para el administrador. */
  suspend(id: string): Promise<MerchantSummary> {
    return this.change(id, (merchant) => merchant.suspend());
  }

  private changeOwn(
    ownerId: string,
    id: string,
    action: (merchant: Merchant) => void | Promise<void>,
  ): Promise<MerchantSummary> {
    return this.change(id, async (merchant) => {
      if (!merchant.belongsTo(ownerId)) throw new MerchantNotFoundError();
      await action(merchant);
    });
  }

  private change(
    id: string,
    action: (merchant: Merchant) => void | Promise<void>,
  ): Promise<MerchantSummary> {
    return this.unitOfWork.run(async () => {
      const merchant = await this.merchants.findById(id);
      if (!merchant) throw new MerchantNotFoundError();
      await action(merchant);
      await this.merchants.save(merchant);
      return merchant.summary();
    });
  }

  /** Quien usa el RUC de una persona debe ser esa persona. */
  private async assertOwnRuc(
    ownerId: string,
    merchant: Merchant,
  ): Promise<void> {
    const dni = dniOf(merchant.ruc ?? '');
    if (dni && !(await this.auth.hasDni(ownerId, dni))) {
      throw new RucOwnerError();
    }
    await this.assertFreeRuc(merchant);
  }

  /** Una tienda sin aprobar no reserva el RUC: podría ser de un impostor. */
  private async assertFreeRuc(merchant: Merchant): Promise<void> {
    if (!merchant.ruc) return;
    const { ownerId } = merchant.toData();
    const others = await this.merchants.findByRuc(merchant.ruc);
    if (
      others.some(
        (other) => other.wasApproved && other.toData().ownerId !== ownerId,
      )
    ) {
      throw new RucAlreadyUsedError();
    }
  }

  private policy() {
    return { allowsLocal: environment.isLocal };
  }
}
