import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import type { Currency, Money } from '../../../../kernel/money/money.js';
import type {
  ChargeQuery,
  ChargeRequest,
  PaymentGateway,
  RefundRequest,
  WebhookReading,
  WebhookRequest,
} from '../../contracts/payment-gateway.interface.js';
import type {
  ChargeCreation,
  ChargeState,
} from '../../domain/payment/payment.model.js';
import type { RefundResult } from '../../domain/refund/refund.model.js';

export const SIGNATURE_HEADER = 'x-simulated-signature';

export interface SimulatedBehavior {
  /** Caída total: no recibe nada. */
  readonly offline: boolean;
  /** Hace lo pedido, pero su respuesta se pierde. */
  readonly losesResponses: boolean;
  readonly rejectsCharges: boolean;
  readonly rejectsRefunds: boolean;
  readonly delayMs: number;
}

interface SimulatedCharge {
  readonly code: string;
  readonly attemptId: string;
  readonly amount: Money;
  readonly returnUrl: string;
  readonly state: ChargeState;
}

interface SimulatedOptions {
  readonly method?: string;
  readonly currency?: Currency;
  /** Front que muestra la página de pago. */
  readonly baseUrl?: string;
}

const NORMAL: SimulatedBehavior = {
  offline: false,
  losesResponses: false,
  rejectsCharges: false,
  rejectsRefunds: false,
  delayMs: 0,
};

/** Pasarela propia para probar cobros, caídas y avisos sin servicios externos. */
export class SimulatedGateway implements PaymentGateway {
  readonly method: string;
  readonly currency: Currency;
  private readonly baseUrl: string;
  private readonly secret = randomBytes(32);
  private readonly charges = new Map<string, SimulatedCharge>();
  private readonly refunds = new Map<string, string>();
  private behavior = NORMAL;

  constructor(options: SimulatedOptions = {}) {
    this.method = options.method ?? 'simulated';
    this.currency = options.currency ?? 'PEN';
    this.baseUrl = options.baseUrl ?? 'http://localhost:4200';
  }

  createCharge(request: ChargeRequest): Promise<ChargeCreation> {
    return this.respond(() => {
      if (this.behavior.rejectsCharges) {
        return { status: 'rejected', reason: 'Medio de pago rechazado.' };
      }
      const existing = this.findByAttempt(request.attemptId);
      const code = existing?.code ?? randomUUID();
      if (!existing) {
        this.charges.set(code, {
          code,
          attemptId: request.attemptId,
          amount: request.amount,
          returnUrl: request.returnUrl,
          state: { status: 'pending' },
        });
      }
      return {
        status: 'created',
        gatewayCode: code,
        paymentUrl: `${this.baseUrl}/simulated-gateway/charges/${code}`,
      };
    });
  }

  findCharge({ attemptId }: ChargeQuery): Promise<ChargeState> {
    return this.respond(
      () => this.findByAttempt(attemptId)?.state ?? { status: 'not-found' },
    );
  }

  closeCharge({ attemptId }: ChargeQuery): Promise<ChargeState> {
    return this.respond(() => {
      const charge = this.findByAttempt(attemptId);
      if (!charge) return { status: 'not-found' };
      if (charge.state.status !== 'pending') return charge.state;
      return this.change(charge, { status: 'closed' });
    });
  }

  refund({
    refundId,
    chargeCode,
    amount,
  }: RefundRequest): Promise<RefundResult> {
    return this.respond(() => {
      const previous = this.refunds.get(refundId);
      if (previous) return { status: 'completed', refundCode: previous };

      const state = this.charges.get(chargeCode)?.state;
      if (
        this.behavior.rejectsRefunds ||
        state?.status !== 'approved' ||
        !state.amount.equals(amount)
      ) {
        return { status: 'rejected', reason: 'Reembolso rechazado.' };
      }
      const refundCode = randomUUID();
      this.refunds.set(refundId, refundCode);
      return { status: 'completed', refundCode };
    });
  }

  async readWebhook({
    headers,
    rawBody,
  }: WebhookRequest): Promise<WebhookReading> {
    const signature = Buffer.from(String(headers[SIGNATURE_HEADER] ?? ''));
    const expected = Buffer.from(this.sign(rawBody));
    if (
      signature.length !== expected.length ||
      !timingSafeEqual(signature, expected)
    ) {
      return { status: 'invalid-signature' };
    }
    const { eventId, attemptId } = JSON.parse(rawBody.toString()) as {
      eventId: string;
      attemptId: string;
    };
    return { status: 'valid', eventId, attemptId };
  }

  /** Cambia cómo se comporta desde ahora; lo que falte vuelve a lo normal. */
  simulate(behavior: Partial<SimulatedBehavior> = {}): void {
    this.behavior = { ...NORMAL, ...behavior };
  }

  getCharge(code: string): SimulatedCharge | undefined {
    return this.charges.get(code);
  }

  /** El cliente paga. `amount` permite simular un monto alterado. */
  pay(code: string, amount?: Money): void {
    const charge = this.requirePending(code);
    this.change(charge, {
      status: 'approved',
      gatewayCode: code,
      amount: amount ?? charge.amount,
    });
  }

  /** El banco rechaza el pago del cliente. */
  reject(code: string): void {
    this.change(this.requirePending(code), {
      status: 'rejected',
      reason: 'Fondos insuficientes.',
    });
  }

  /** Aviso firmado del estado actual. Enviarlo otra vez simula una repetición. */
  createWebhook(code: string): WebhookRequest {
    const charge = this.charges.get(code);
    if (!charge) throw new Error('El cobro simulado no existe.');
    const rawBody = Buffer.from(
      JSON.stringify({
        eventId: `${code}:${charge.state.status}`,
        attemptId: charge.attemptId,
      }),
    );
    return { headers: { [SIGNATURE_HEADER]: this.sign(rawBody) }, rawBody };
  }

  private async respond<T extends { readonly status: string }>(
    action: () => T,
  ): Promise<T | { readonly status: 'unknown' }> {
    const { offline, losesResponses, delayMs } = this.behavior;
    if (delayMs > 0) await wait(delayMs);
    if (offline) return { status: 'unknown' };
    const response = action();
    return losesResponses ? { status: 'unknown' } : response;
  }

  private findByAttempt(attemptId: string): SimulatedCharge | undefined {
    return [...this.charges.values()].find(
      (charge) => charge.attemptId === attemptId,
    );
  }

  private requirePending(code: string): SimulatedCharge {
    const charge = this.charges.get(code);
    if (charge?.state.status !== 'pending') {
      throw new Error('El cobro simulado no está pendiente.');
    }
    return charge;
  }

  private change(charge: SimulatedCharge, state: ChargeState): ChargeState {
    this.charges.set(charge.code, { ...charge, state });
    return state;
  }

  private sign(body: Buffer): string {
    return createHmac('sha256', this.secret).update(body).digest('hex');
  }
}
