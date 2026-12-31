import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  EVENT_BUS,
  type EventBus,
} from '../../../../infrastructure/contracts/event-bus.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import {
  MERCHANT_WEBHOOK,
  type MerchantWebhook,
  type TestDelivery,
} from '../../contracts/merchant-webhook.interface.js';
import {
  NOTICE_REPOSITORY,
  type NoticeRepository,
} from '../../contracts/notice-repository.interface.js';
import {
  ORDER_REPOSITORY,
  type OrderFilter,
  type OrderRepository,
} from '../../contracts/order-repository.interface.js';
import { NoticeNotFoundError } from '../../domain/notice/notice.errors.js';
import {
  NOTICE_READY,
  type NoticeReady,
} from '../../domain/notice/notice.events.js';
import type { Notice } from '../../domain/notice/notice.js';
import { StoresService } from '../stores/stores.service.js';
import type {
  MerchantActivity,
  MerchantOrderPage,
  NoticeSummary,
} from './activity.model.js';

const { commissionPercent, maxNoticeFailures } = businessRules.merchant;

/**
 * Ventas, pagos y avisos de una tienda, para quienes la manejan. Para los demás
 * se comporta como si no existiera.
 */
@Injectable()
export class ActivityService {
  constructor(
    private readonly accounts: StoresService,
    @Inject(ORDER_REPOSITORY) private readonly orders: OrderRepository,
    @Inject(NOTICE_REPOSITORY) private readonly notices: NoticeRepository,
    @Inject(MERCHANT_WEBHOOK) private readonly webhook: MerchantWebhook,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async get(accountId: string, merchantId: string): Promise<MerchantActivity> {
    await this.accounts.findManaged(accountId, merchantId);
    return {
      commissionPercent,
      totals: await this.orders.sumSettlements(merchantId),
    };
  }

  async getOrders(
    accountId: string,
    merchantId: string,
    filter: OrderFilter,
  ): Promise<MerchantOrderPage> {
    await this.accounts.findManaged(accountId, merchantId);
    const { orders, total } = await this.orders.findPage(merchantId, filter);
    const notices = new Map(
      (await this.notices.findByOrders(orders.map(({ id }) => id))).map(
        (notice) => [notice.toData().orderId, notice],
      ),
    );
    return {
      total,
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
    accountId: string,
    merchantId: string,
    noticeId: string,
  ): Promise<void> {
    await this.accounts.findManaged(accountId, merchantId);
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
  async sendTest(accountId: string, merchantId: string): Promise<TestDelivery> {
    const merchant = await this.accounts.findManaged(accountId, merchantId);
    return this.webhook.sendTest(merchant.toData(), this.clock.now());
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
