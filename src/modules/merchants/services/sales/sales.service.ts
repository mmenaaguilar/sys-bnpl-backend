import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import { environment } from '../../../../config/environment.js';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  EVENT_BUS,
  type EventBus,
} from '../../../../infrastructure/contracts/event-bus.interface.js';
import {
  NOTIFIER,
  type Notifier,
} from '../../../../infrastructure/contracts/notifier.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import { processInBatches } from '../../../../kernel/batches.js';
import {
  AccountingService,
  type JournalLine,
} from '../../../accounting/index.js';
import {
  MERCHANT_REPOSITORY,
  type MerchantRepository,
} from '../../contracts/merchant-repository.interface.js';
import {
  MERCHANT_WEBHOOK,
  type MerchantWebhook,
} from '../../contracts/merchant-webhook.interface.js';
import {
  NOTICE_REPOSITORY,
  type NoticeRepository,
} from '../../contracts/notice-repository.interface.js';
import {
  ORDER_REPOSITORY,
  type OrderRepository,
} from '../../contracts/order-repository.interface.js';
import {
  TEAM_REPOSITORY,
  type TeamRepository,
} from '../../contracts/team-repository.interface.js';
import {
  MerchantNotFoundError,
  OwnMerchantPurchaseError,
} from '../../domain/merchant/merchant.errors.js';
import type { Merchant } from '../../domain/merchant/merchant.js';
import {
  NOTICE_READY,
  type NoticeReady,
} from '../../domain/notice/notice.events.js';
import type { NoticeType } from '../../domain/notice/notice.model.js';
import { Notice } from '../../domain/notice/notice.js';
import {
  OrderAlreadyRegisteredError,
  OrderNotFoundError,
} from '../../domain/order/order.errors.js';
import type {
  NewOrder,
  OrderSummary,
  Settlement,
} from '../../domain/order/order.model.js';
import { Order } from '../../domain/order/order.js';
import { describeKey } from '../stores/stores.service.js';

const { commissionPercent, maxNoticeFailures } = businessRules.merchant;

/** Tiendas afiliadas: sus pedidos, lo que se les paga y los avisos. */
@Injectable()
export class SalesService {
  constructor(
    @Inject(MERCHANT_REPOSITORY)
    private readonly merchants: MerchantRepository,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(NOTICE_REPOSITORY) private readonly notices: NoticeRepository,
    @Inject(MERCHANT_WEBHOOK) private readonly webhook: MerchantWebhook,
    private readonly accounting: AccountingService,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(TEAM_REPOSITORY) private readonly team: TeamRepository,
  ) {}

  /** Identifica a una tienda por su clave secreta. */
  authenticate(key: string): Promise<Merchant | undefined> {
    return this.merchants.findByKeyHash(describeKey(key).keyHash);
  }

  /** Repetir el mismo pedido devuelve el mismo enlace. */
  async registerOrder(
    merchant: Merchant,
    input: NewOrder,
  ): Promise<{ readonly orderId: string; readonly checkoutUrl: string }> {
    merchant.assertCanSell();
    const order = Order.register(input, merchant.toData(), {
      id: randomUUID(),
      commissionPercent,
      createdAt: this.clock.now(),
    });
    const { id } = await this.unitOfWork.run(async () => {
      const existing = await this.orders.findByMerchantOrder(
        merchant.id,
        input.merchantOrderId,
      );
      if (!existing) {
        await this.orders.save(order);
        return order;
      }
      if (!existing.hasSameDetails(input)) {
        throw new OrderAlreadyRegisteredError(input.merchantOrderId);
      }
      return existing;
    });
    return {
      orderId: id,
      checkoutUrl: `${environment.frontUrl}/checkout/${id}`,
    };
  }

  async getOrder(orderId: string): Promise<OrderSummary | undefined> {
    const order = await this.orders.findById(orderId);
    if (!order) return undefined;
    const { id, merchantId, amount, description, status } = order.toData();
    const merchant = await this.merchants.findById(merchantId);
    return (
      merchant && {
        id,
        merchantId,
        merchantName: merchant.name,
        amount,
        description,
        status,
        returnUrl: order.returnUrl,
      }
    );
  }

  /** Falla si la tienda dejó de vender o si el cliente la maneja. */
  async assertCanBuy(orderId: string, customerId: string): Promise<void> {
    const { merchantId } = (await this.findOrder(orderId)).toData();
    const merchant = await this.merchants.findById(merchantId);
    if (!merchant) throw new MerchantNotFoundError();
    merchant.assertCanSellTo(customerId);
    if (await this.team.isCollaborator(merchantId, customerId)) {
      throw new OwnMerchantPurchaseError();
    }
  }

  /**
   * Aprueba el pedido, registra la venta y el pago a la tienda, y deja listo
   * el aviso. Se une a la unidad de trabajo de quien lo llama.
   */
  async settleMerchant(orderId: string): Promise<void> {
    await this.unitOfWork.run(async () => {
      const order = await this.findOrder(orderId);
      if (!order.approve()) return;
      await this.orders.save(order);
      await this.orders.addSettlement(
        order.settle(randomUUID(), 'payment', this.clock.now()),
      );
      await this.recordSale(order);
      await this.addNotice(order, 'order.approved');
    });
  }

  /** Anula un pedido que no llegó a aprobarse y deja listo el aviso. */
  async cancelOrder(orderId: string): Promise<void> {
    await this.unitOfWork.run(async () => {
      const order = await this.findOrder(orderId);
      if (!order.cancel()) return;
      await this.orders.save(order);
      await this.addNotice(order, 'order.cancelled');
    });
  }

  /** La tienda devuelve lo que recibió y se le devuelve la comisión. */
  async returnOrder(orderId: string): Promise<void> {
    await this.unitOfWork.run(async () => {
      const order = await this.findOrder(orderId);
      if (!order.returnPurchase()) return;
      await this.orders.save(order);
      await this.orders.addSettlement(
        order.settle(randomUUID(), 'return', this.clock.now()),
      );
      const references = accountingReferences(orderId);
      await this.accounting.reverse(references.sale);
      await this.accounting.reverse(references.payment);
    });
  }

  /** Envía los avisos que ya toca enviar. Un fallo se reintenta más tarde. */
  async sendPendingNotices(): Promise<void> {
    await processInBatches(
      (page) => this.notices.findDue(this.clock.now(), maxNoticeFailures, page),
      async (id) => {
        const notice = await this.notices.findById(id);
        const merchant =
          notice && (await this.merchants.findById(notice.merchantId));
        if (merchant) await this.sendNotice(merchant, notice);
      },
    );
  }

  getSettlements(merchantId: string): Promise<Settlement[]> {
    return this.orders.findSettlements(merchantId);
  }

  private async sendNotice(merchant: Merchant, notice: Notice): Promise<void> {
    const isDelivered = await this.webhook.send(
      merchant.toData(),
      notice.toData(),
      this.clock.now(),
    );
    if (isDelivered) notice.markDelivered(this.clock.now());
    else notice.markFailed(this.clock.now());
    await this.notices.save(notice);

    const { failures, merchantOrderId } = notice.toData();
    if (!isDelivered && failures === maxNoticeFailures) {
      await this.notifier.notify({
        recipientId: 'admin',
        subject: 'Tienda sin respuesta',
        message: `${merchant.name} no recibió el aviso del pedido ${merchantOrderId}.`,
      });
    }
  }

  private async findOrder(orderId: string): Promise<Order> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new OrderNotFoundError();
    return order;
  }

  private async recordSale(order: Order): Promise<void> {
    const { commission, net } = order;
    const { amount } = order.toData();
    const references = accountingReferences(order.id);
    const commissionLines: JournalLine[] = commission.isZero()
      ? []
      : [{ account: 'commission-income', side: 'credit', amount: commission }];
    await this.accounting.record({
      concept: 'Venta en cuotas',
      reference: references.sale,
      lines: [
        { account: 'installments-receivable', side: 'debit', amount },
        { account: 'merchants-payable', side: 'credit', amount: net },
        ...commissionLines,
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
  }

  private async addNotice(order: Order, type: NoticeType): Promise<void> {
    const { id, merchantId, merchantOrderId } = order.toData();
    const now = this.clock.now();
    await this.notices.save(
      Notice.create({
        id: randomUUID(),
        merchantId,
        orderId: id,
        merchantOrderId,
        type,
        createdAt: now,
      }),
    );
    const event: NoticeReady = { name: NOTICE_READY, occurredAt: now };
    await this.events.publish(event);
  }
}

function accountingReferences(orderId: string) {
  return { sale: `sale:${orderId}`, payment: `merchant-paid:${orderId}` };
}
