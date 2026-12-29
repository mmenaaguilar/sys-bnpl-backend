import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../config/business-rules.js';
import { environment } from '../../config/environment.js';
import {
  CLOCK,
  type Clock,
} from '../../infrastructure/contracts/clock.interface.js';
import {
  NOTIFIER,
  type Notifier,
} from '../../infrastructure/contracts/notifier.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../infrastructure/contracts/unit-of-work.interface.js';
import type { Money } from '../../kernel/money/money.js';
import { AccountingService } from '../accounting/index.js';
import {
  MERCHANT_WEBHOOK,
  type MerchantWebhook,
} from './merchant-webhook.interface.js';
import {
  InvalidOrderError,
  InvalidOrderStateError,
  OrderAlreadyRegisteredError,
  OrderNotFoundError,
} from './merchants.errors.js';
import type {
  Merchant,
  MerchantNotice,
  NewOrder,
  Order,
  OrderStatus,
  OrderSummary,
  Settlement,
} from './merchants.model.js';
import { MerchantsRepository } from './merchants.repository.js';

const { commissionPercent, maxNoticeFailures } = businessRules.merchant;
const MAX_RETRY_MINUTES = 60;

export const hashKey = (key: string): string =>
  createHash('sha256').update(key).digest('hex');

/** Tiendas afiliadas: sus pedidos, lo que se les paga y los avisos. */
@Injectable()
export class MerchantsService {
  constructor(
    private readonly repository: MerchantsRepository,
    private readonly accounting: AccountingService,
    @Inject(MERCHANT_WEBHOOK) private readonly webhook: MerchantWebhook,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Identifica a una tienda por su clave secreta. */
  async authenticate(key: string): Promise<Merchant | undefined> {
    return this.repository.findMerchantByKeyHash(hashKey(key));
  }

  /** Repetir el mismo pedido devuelve el mismo enlace. */
  async registerOrder(
    merchant: Merchant,
    input: NewOrder,
  ): Promise<{ readonly orderId: string; readonly checkoutUrl: string }> {
    this.validate(merchant, input);
    const order = await this.unitOfWork.run(async () => {
      const existing = await this.repository.findMerchantOrder(
        merchant.id,
        input.merchantOrderId,
      );
      if (existing) {
        if (!isSameOrder(existing, input)) {
          throw new OrderAlreadyRegisteredError(input.merchantOrderId);
        }
        return existing;
      }
      const created: Order = {
        ...input,
        id: randomUUID(),
        merchantId: merchant.id,
        status: 'pending',
        commissionPercent,
        createdAt: this.clock.now(),
      };
      await this.repository.saveOrder(created);
      return created;
    });
    return {
      orderId: order.id,
      checkoutUrl: `${environment.frontUrl}/checkout/${order.id}`,
    };
  }

  async getOrder(orderId: string): Promise<OrderSummary | undefined> {
    const order = await this.repository.findOrder(orderId);
    const merchant =
      order && (await this.repository.findMerchant(order.merchantId));
    if (!order || !merchant) return undefined;
    const { id, merchantId, amount, description, status } = order;
    return {
      id,
      merchantId,
      merchantName: merchant.name,
      amount,
      description,
      status,
      returnUrl: status === 'approved' ? order.successUrl : order.cancelUrl,
    };
  }

  /**
   * Aprueba el pedido, registra la venta y el pago a la tienda, y deja listo
   * el aviso. Se une a la unidad de trabajo de quien lo llama.
   */
  async settleMerchant(orderId: string): Promise<void> {
    await this.changeOrder(orderId, 'pending', 'approved', async (order) => {
      const { amount } = order;
      const { commission, net } = await this.saveSettlement(order, 'payment');
      const references = accountingReferences(orderId);
      await this.accounting.record({
        concept: 'Venta en cuotas',
        reference: references.sale,
        lines: [
          { account: 'installments-receivable', side: 'debit', amount },
          { account: 'merchants-payable', side: 'credit', amount: net },
          ...(commission.isZero()
            ? []
            : [
                {
                  account: 'commission-income',
                  side: 'credit',
                  amount: commission,
                } as const,
              ]),
        ],
      });
      await this.accounting.record({
        concept: 'Pago a la tienda',
        reference: references.payment,
        lines: [
          { account: 'merchants-payable', side: 'debit', amount: net },
          { account: 'cash', side: 'credit', amount: net },
        ],
      });
      await this.addNotice(order, 'order.approved');
    });
  }

  /** Anula un pedido que no llegó a aprobarse y deja listo el aviso. */
  async cancelOrder(orderId: string): Promise<void> {
    await this.changeOrder(orderId, 'pending', 'cancelled', (order) =>
      this.addNotice(order, 'order.cancelled'),
    );
  }

  /** La tienda devuelve lo que recibió y se le devuelve la comisión. */
  async returnOrder(orderId: string): Promise<void> {
    await this.changeOrder(orderId, 'approved', 'returned', async (order) => {
      await this.saveSettlement(order, 'return');
      const references = accountingReferences(orderId);
      await this.accounting.reverse(references.sale);
      await this.accounting.reverse(references.payment);
    });
  }

  /** Envía los avisos que ya toca enviar. Un fallo se reintenta más tarde. */
  async sendPendingNotices(): Promise<void> {
    for (const notice of await this.repository.findPendingNotices()) {
      const isDue =
        notice.failures < maxNoticeFailures &&
        this.clock.now() >= notice.nextAttemptAt;
      const merchant =
        isDue && (await this.repository.findMerchant(notice.merchantId));
      if (merchant) await this.sendNotice(merchant, notice);
    }
  }

  async getSettlements(merchantId: string): Promise<Settlement[]> {
    return this.repository.findSettlements(merchantId);
  }

  private async sendNotice(
    merchant: Merchant,
    notice: MerchantNotice,
  ): Promise<void> {
    const isDelivered = await this.webhook.send(
      merchant,
      notice,
      this.clock.now(),
    );
    const now = this.clock.now();
    if (isDelivered) {
      await this.repository.saveNotice({ ...notice, deliveredAt: now });
      return;
    }
    const failures = notice.failures + 1;
    const delay = Math.min(2 ** notice.failures, MAX_RETRY_MINUTES);
    await this.repository.saveNotice({
      ...notice,
      failures,
      nextAttemptAt: new Date(now.getTime() + delay * 60_000),
    });
    if (failures === maxNoticeFailures) {
      await this.notifier.notify({
        recipientId: 'admin',
        subject: 'Tienda sin respuesta',
        message: `${merchant.name} no recibió el aviso del pedido ${notice.merchantOrderId}.`,
      });
    }
  }

  /** Repetir un cambio ya hecho no tiene efecto. */
  private async changeOrder(
    orderId: string,
    from: OrderStatus,
    to: OrderStatus,
    apply: (order: Order) => Promise<void>,
  ): Promise<void> {
    await this.unitOfWork.run(async () => {
      const order = await this.repository.findOrder(orderId);
      if (!order) throw new OrderNotFoundError();
      if (order.status === to) return;
      if (order.status !== from) throw new InvalidOrderStateError();
      await this.repository.saveOrder({ ...order, status: to });
      await apply(order);
    });
  }

  private async saveSettlement(
    order: Order,
    type: Settlement['type'],
  ): Promise<{ readonly commission: Money; readonly net: Money }> {
    const { amount, merchantId, merchantOrderId } = order;
    const commission = amount.percentage(order.commissionPercent);
    const net = amount.subtract(commission);
    await this.repository.saveSettlement({
      id: randomUUID(),
      merchantId,
      orderId: order.id,
      merchantOrderId,
      type,
      amount,
      commission,
      net,
      date: this.clock.now(),
    });
    return { commission, net };
  }

  private async addNotice(
    { id, merchantId, merchantOrderId }: Order,
    type: MerchantNotice['type'],
  ): Promise<void> {
    const now = this.clock.now();
    await this.repository.saveNotice({
      id: randomUUID(),
      merchantId,
      orderId: id,
      merchantOrderId,
      type,
      createdAt: now,
      failures: 0,
      nextAttemptAt: now,
    });
  }

  private validate(merchant: Merchant, order: NewOrder): void {
    if (!order.merchantOrderId.trim() || !order.description.trim()) {
      throw new InvalidOrderError('El pedido necesita número y descripción.');
    }
    if (order.amount.isZero() || order.amount.currency !== 'PEN') {
      throw new InvalidOrderError(
        'El monto debe ser en soles y mayor que cero.',
      );
    }
    for (const url of [order.successUrl, order.cancelUrl]) {
      const origin = URL.canParse(url) ? new URL(url).origin : undefined;
      if (!origin || !merchant.returnOrigins.includes(origin)) {
        throw new InvalidOrderError(
          'La dirección de retorno no pertenece a un dominio registrado.',
        );
      }
    }
  }
}

function accountingReferences(orderId: string) {
  return { sale: `sale:${orderId}`, payment: `merchant-paid:${orderId}` };
}

function isSameOrder(order: Order, input: NewOrder): boolean {
  return (
    order.amount.equals(input.amount) &&
    order.description === input.description &&
    order.successUrl === input.successUrl &&
    order.cancelUrl === input.cancelUrl
  );
}
