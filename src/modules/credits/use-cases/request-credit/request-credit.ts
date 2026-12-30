import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import {
  type OrderSummary,
  MerchantsService,
} from '../../../merchants/index.js';
import { RiskService } from '../../../risk/index.js';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import {
  OrderNotAvailableError,
  TermsNotAcceptedError,
} from '../../domain/credit/credit.errors.js';
import { Credit } from '../../domain/credit/credit.js';
import type {
  CreditQuote,
  RequestCreditInput,
} from './request-credit.model.js';

/** Muestra las condiciones de una compra en cuotas y la crea si se aceptan. */
@Injectable()
export class RequestCredit {
  constructor(
    @Inject(CREDIT_REPOSITORY) private readonly credits: CreditRepository,
    private readonly merchants: MerchantsService,
    private readonly risk: RiskService,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Solo consulta: no reserva cupo ni guarda nada. */
  async quote(customerId: string, orderId: string): Promise<CreditQuote> {
    const credit = this.build(
      customerId,
      await this.findOrder(orderId, customerId),
    );
    const { installments, terms, total } = credit.toData();
    return {
      orderId,
      total,
      installments: installments.map(({ number, amount, dueAt }) => ({
        number,
        amount,
        dueAt,
      })),
      lateFeePerInstallment: terms.lateFeePerInstallment,
      maxLateFeePerCredit: terms.maxLateFeePerCredit,
      assessment: await this.risk.assess(customerId, total),
    };
  }

  /** Reserva el cupo y devuelve el crédito. Repetirlo devuelve el mismo. */
  async execute({
    customerId,
    orderId,
    acceptsTerms,
  }: RequestCreditInput): Promise<string> {
    if (!acceptsTerms) throw new TermsNotAcceptedError();
    return this.unitOfWork.run(async () => {
      const existing = await this.credits.findByOrder(orderId);
      if (existing) {
        if (existing.customerId !== customerId || existing.isClosed()) {
          throw new OrderNotAvailableError();
        }
        return existing.id;
      }
      const credit = this.build(
        customerId,
        await this.findOrder(orderId, customerId),
      );
      await this.risk.reserveLimit(customerId, credit.id, credit.total);
      await this.credits.save(credit);
      return credit.id;
    });
  }

  private async findOrder(
    orderId: string,
    customerId: string,
  ): Promise<OrderSummary> {
    const order = await this.merchants.getOrder(orderId);
    if (order?.status !== 'pending') throw new OrderNotAvailableError();
    await this.merchants.assertCanBuy(orderId, customerId);
    return order;
  }

  private build(customerId: string, order: OrderSummary): Credit {
    return Credit.create({
      id: randomUUID(),
      customerId,
      merchantId: order.merchantId,
      merchantName: order.merchantName,
      orderId: order.id,
      description: order.description,
      total: order.amount,
      terms: businessRules.credit,
      createdAt: this.clock.now(),
    });
  }
}
