import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../config/business-rules.js';
import {
  CLOCK,
  type Clock,
} from '../../infrastructure/contracts/clock.interface.js';
import {
  EVENT_BUS,
  type EventBus,
} from '../../infrastructure/contracts/event-bus.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../infrastructure/contracts/unit-of-work.interface.js';
import {
  MERCHANT_REPOSITORY,
  type MerchantRepository,
} from './contracts/merchant-repository.interface.js';
import {
  MERCHANT_WEBHOOK,
  type MerchantWebhook,
  type TestDelivery,
} from './contracts/merchant-webhook.interface.js';
import {
  NOTICE_REPOSITORY,
  type NoticeRepository,
} from './contracts/notice-repository.interface.js';
import {
  ORDER_REPOSITORY,
  type OrderRepository,
} from './contracts/order-repository.interface.js';
import { MerchantNotFoundError } from './domain/merchant/merchant.errors.js';
import type { Merchant } from './domain/merchant/merchant.js';
import { NoticeNotFoundError } from './domain/notice/notice.errors.js';
import {
  NOTICE_READY,
  type NoticeReady,
} from './domain/notice/notice.events.js';
import type { Notice } from './domain/notice/notice.js';
import type {
  MerchantActivity,
  NoticeSummary,
} from './merchant-activity.model.js';

const { commissionPercent, maxNoticeFailures } = businessRules.merchant;
const RECENT_ORDERS = 100;

/**
 * Lo que el dueño ve de su tienda: ventas, pagos y avisos. Para quien no es el
 * dueño, la tienda se comporta como si no existiera.
 */
@Injectable()
export class MerchantActivityService {
  constructor(
    @Inject(MERCHANT_REPOSITORY)
    private readonly merchants: MerchantRepository,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(NOTICE_REPOSITORY) private readonly notices: NoticeRepository,
    @Inject(MERCHANT_WEBHOOK) private readonly webhook: MerchantWebhook,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async get(ownerId: string, merchantId: string): Promise<MerchantActivity> {
    await this.findOwn(ownerId, merchantId);
    const orders = await this.orders.findRecent(merchantId, RECENT_ORDERS);
    const notices = new Map(
      (await this.notices.findByOrders(orders.map(({ id }) => id))).map(
        (notice) => [notice.toData().orderId, notice],
      ),
    );
    return {
      commissionPercent,
      totals: await this.orders.sumSettlements(merchantId),
      orders: orders.map((order) => {
        const { id, merchantOrderId, description, status, createdAt, amount } =
          order.toData();
        const notice = notices.get(id);
        return {
          id,
          merchantOrderId,
          description,
          status,
          createdAt,
          amount,
          commission: order.commission,
          net: order.net,
          notice: notice && summarize(notice),
        };
      }),
    };
  }

  /** Vuelve a enviar enseguida un aviso que no ha llegado. */
  async resendNotice(
    ownerId: string,
    merchantId: string,
    noticeId: string,
  ): Promise<void> {
    await this.findOwn(ownerId, merchantId);
    await this.unitOfWork.run(async () => {
      const notice = await this.notices.findById(noticeId);
      if (notice?.merchantId !== merchantId) throw new NoticeNotFoundError();
      const now = this.clock.now();
      if (!notice.restart(now)) return;
      await this.notices.save(notice);
      const event: NoticeReady = { name: NOTICE_READY, occurredAt: now };
      await this.events.publish(event);
    });
  }

  /** Envía un aviso de prueba firmado y cuenta cómo respondió la tienda. */
  async sendTest(ownerId: string, merchantId: string): Promise<TestDelivery> {
    const merchant = await this.findOwn(ownerId, merchantId);
    return this.webhook.sendTest(merchant.toData(), this.clock.now());
  }

  private async findOwn(ownerId: string, id: string): Promise<Merchant> {
    const merchant = await this.merchants.findById(id);
    if (!merchant?.belongsTo(ownerId)) throw new MerchantNotFoundError();
    return merchant;
  }
}

function summarize(notice: Notice): NoticeSummary {
  const { id, type, failures, deliveredAt } = notice.toData();
  const isExhausted = failures >= maxNoticeFailures;
  return {
    id,
    type,
    failures,
    deliveredAt,
    status: deliveredAt ? 'delivered' : isExhausted ? 'failed' : 'waiting',
  };
}
