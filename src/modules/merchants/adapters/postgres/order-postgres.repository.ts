import type { PostgresDatabase } from '../../../../infrastructure/adapters/postgres/postgres.database.js';
import { toMoney } from '../../../../infrastructure/adapters/postgres/rows.js';
import type {
  OrderFilter,
  OrderPage,
  OrderRepository,
} from '../../contracts/order-repository.interface.js';
import { Order } from '../../domain/order/order.js';
import type {
  OrderStatus,
  Settlement,
  SettlementTotals,
} from '../../domain/order/order.model.js';

interface OrderRow {
  readonly id: string;
  readonly merchant_id: string;
  readonly merchant_order_id: string;
  readonly amount_cents: number;
  readonly currency: string;
  readonly description: string;
  readonly success_url: string;
  readonly cancel_url: string;
  readonly commission_percent: number;
  readonly status: OrderStatus;
  readonly created_at: Date;
}

interface SettlementRow {
  readonly id: string;
  readonly merchant_id: string;
  readonly order_id: string;
  readonly merchant_order_id: string;
  readonly type: Settlement['type'];
  readonly amount_cents: number;
  readonly commission_cents: number;
  readonly net_cents: number;
  readonly currency: string;
  readonly date: Date;
}

export class OrderPostgresRepository implements OrderRepository {
  constructor(private readonly database: PostgresDatabase) {}

  /** De un pedido guardado solo cambia el estado. */
  async save(order: Order): Promise<void> {
    const data = order.toData();
    await this.database.query(
      `INSERT INTO merchants.orders
         (id, merchant_id, merchant_order_id, amount_cents, currency, description,
          success_url, cancel_url, commission_percent, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (id) DO UPDATE SET status = excluded.status`,
      [
        data.id,
        data.merchantId,
        data.merchantOrderId,
        data.amount.cents,
        data.amount.currency,
        data.description,
        data.successUrl,
        data.cancelUrl,
        data.commissionPercent,
        data.status,
        data.createdAt,
      ],
    );
  }

  async findById(id: string): Promise<Order | undefined> {
    const [row] = await this.database.query<OrderRow>(
      'SELECT * FROM merchants.orders WHERE id = $1',
      [id],
    );
    return row && toOrder(row);
  }

  async findByMerchantOrder(
    merchantId: string,
    merchantOrderId: string,
  ): Promise<Order | undefined> {
    const [row] = await this.database.query<OrderRow>(
      `SELECT * FROM merchants.orders
       WHERE merchant_id = $1 AND merchant_order_id = $2`,
      [merchantId, merchantOrderId],
    );
    return row && toOrder(row);
  }

  async findPage(
    merchantId: string,
    { offset, limit, from, until }: OrderFilter,
  ): Promise<OrderPage> {
    const matches = `merchant_id = $1
      AND ($2::timestamptz IS NULL OR created_at >= $2)
      AND ($3::timestamptz IS NULL OR created_at < $3)`;
    const values = [merchantId, from ?? null, until ?? null];
    const rows = await this.database.query<OrderRow>(
      `SELECT * FROM merchants.orders WHERE ${matches}
       ORDER BY sequence DESC LIMIT $4 OFFSET $5`,
      [...values, limit, offset],
    );
    const [count] = await this.database.query<{ total: number }>(
      `SELECT count(*)::bigint AS total FROM merchants.orders WHERE ${matches}`,
      values,
    );
    return { orders: rows.map(toOrder), total: count?.total ?? 0 };
  }

  async sumSettlements(merchantId: string): Promise<SettlementTotals> {
    const [row] = await this.database.query<Record<string, number>>(
      `SELECT
         coalesce(sum(amount_cents) FILTER (WHERE type = 'payment'), 0)::bigint
           AS sales,
         coalesce(sum(amount_cents) FILTER (WHERE type = 'return'), 0)::bigint
           AS returns,
         coalesce(sum(CASE type WHEN 'payment' THEN commission_cents
           ELSE -commission_cents END), 0)::bigint AS commission,
         coalesce(sum(CASE type WHEN 'payment' THEN net_cents
           ELSE -net_cents END), 0)::bigint AS net
       FROM merchants.settlements WHERE merchant_id = $1 AND currency = 'PEN'`,
      [merchantId],
    );
    const total = (name: string) => toMoney(row?.[name] ?? 0, 'PEN');
    return {
      sales: total('sales'),
      returns: total('returns'),
      commission: total('commission'),
      net: total('net'),
    };
  }

  async addSettlement(settlement: Settlement): Promise<void> {
    await this.database.query(
      `INSERT INTO merchants.settlements
         (id, merchant_id, order_id, merchant_order_id, type, amount_cents,
          commission_cents, net_cents, currency, date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        settlement.id,
        settlement.merchantId,
        settlement.orderId,
        settlement.merchantOrderId,
        settlement.type,
        settlement.amount.cents,
        settlement.commission.cents,
        settlement.net.cents,
        settlement.amount.currency,
        settlement.date,
      ],
    );
  }

  async findSettlements(merchantId: string): Promise<Settlement[]> {
    const rows = await this.database.query<SettlementRow>(
      `SELECT * FROM merchants.settlements
       WHERE merchant_id = $1 ORDER BY sequence`,
      [merchantId],
    );
    return rows.map((row) => ({
      id: row.id,
      merchantId: row.merchant_id,
      orderId: row.order_id,
      merchantOrderId: row.merchant_order_id,
      type: row.type,
      amount: toMoney(row.amount_cents, row.currency),
      commission: toMoney(row.commission_cents, row.currency),
      net: toMoney(row.net_cents, row.currency),
      date: row.date,
    }));
  }
}

function toOrder(row: OrderRow): Order {
  return Order.restore({
    id: row.id,
    merchantId: row.merchant_id,
    merchantOrderId: row.merchant_order_id,
    amount: toMoney(row.amount_cents, row.currency),
    description: row.description,
    successUrl: row.success_url,
    cancelUrl: row.cancel_url,
    commissionPercent: row.commission_percent,
    status: row.status,
    createdAt: row.created_at,
  });
}
