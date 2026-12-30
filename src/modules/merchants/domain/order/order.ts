import type { Money } from '../../../../kernel/money/money.js';
import type { MerchantData } from '../merchant/merchant.model.js';
import { InvalidOrderError, InvalidOrderStateError } from './order.errors.js';
import type {
  NewOrder,
  OrderData,
  OrderStatus,
  Settlement,
} from './order.model.js';

/** Pedido de una tienda que un cliente quiere pagar en cuotas. */
export class Order {
  private constructor(private data: OrderData) {}

  static register(
    input: NewOrder,
    merchant: Pick<MerchantData, 'id' | 'returnOrigins'>,
    context: Pick<OrderData, 'id' | 'commissionPercent' | 'createdAt'>,
  ): Order {
    if (!input.merchantOrderId.trim() || !input.description.trim()) {
      throw new InvalidOrderError('El pedido necesita número y descripción.');
    }
    if (input.amount.isZero() || input.amount.currency !== 'PEN') {
      throw new InvalidOrderError(
        'El monto debe ser en soles y mayor que cero.',
      );
    }
    for (const url of [input.successUrl, input.cancelUrl]) {
      const origin = URL.canParse(url) ? new URL(url).origin : undefined;
      if (!origin || !merchant.returnOrigins.includes(origin)) {
        throw new InvalidOrderError(
          'La dirección de retorno no pertenece a un dominio registrado.',
        );
      }
    }
    return new Order({
      ...input,
      ...context,
      merchantId: merchant.id,
      status: 'pending',
    });
  }

  /** Recupera un pedido guardado. */
  static restore(data: OrderData): Order {
    return new Order(data);
  }

  get id(): string {
    return this.data.id;
  }

  get commission(): Money {
    return this.data.amount.percentage(this.data.commissionPercent);
  }

  /** Lo que recibe la tienda. */
  get net(): Money {
    return this.data.amount.subtract(this.commission);
  }

  /** Página de la tienda a la que debe volver el cliente. */
  get returnUrl(): string {
    const { status, successUrl, cancelUrl } = this.data;
    return status === 'approved' ? successUrl : cancelUrl;
  }

  toData(): OrderData {
    return { ...this.data, createdAt: new Date(this.data.createdAt) };
  }

  hasSameDetails(input: NewOrder): boolean {
    const { amount, description, successUrl, cancelUrl } = this.data;
    return (
      amount.equals(input.amount) &&
      description === input.description &&
      successUrl === input.successUrl &&
      cancelUrl === input.cancelUrl
    );
  }

  /** Devuelve `false` si ya estaba aprobado. */
  approve(): boolean {
    return this.change('pending', 'approved');
  }

  /** Solo si no llegó a aprobarse. Devuelve `false` si ya estaba anulado. */
  cancel(): boolean {
    return this.change('pending', 'cancelled');
  }

  /** Solo si se aprobó. Devuelve `false` si ya estaba devuelto. */
  returnPurchase(): boolean {
    return this.change('approved', 'returned');
  }

  /** Detalla lo que se paga a la tienda o lo que ella devuelve. */
  settle(id: string, type: Settlement['type'], date: Date): Settlement {
    const { merchantId, merchantOrderId, amount } = this.data;
    return {
      id,
      merchantId,
      orderId: this.id,
      merchantOrderId,
      type,
      amount,
      commission: this.commission,
      net: this.net,
      date,
    };
  }

  private change(from: OrderStatus, to: OrderStatus): boolean {
    if (this.data.status === to) return false;
    if (this.data.status !== from) throw new InvalidOrderStateError();
    this.data = { ...this.data, status: to };
    return true;
  }
}
