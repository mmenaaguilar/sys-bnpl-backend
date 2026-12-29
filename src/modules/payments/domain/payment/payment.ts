import type { Money } from '../../../../kernel/money/money.js';
import { Refund } from '../refund/refund.js';
import type { RefundKind } from '../refund/refund.model.js';
import { PaymentAttempt } from './payment-attempt.js';
import {
  AttemptInProgressError,
  AttemptNotApprovedError,
  InvalidPaymentError,
  PaymentAlreadyPaidError,
  PaymentNotFoundError,
} from './payment.errors.js';
import { PAYMENT_CONFIRMED } from './payment.events.js';
import type {
  AttemptResolution,
  ChargeCreation,
  ChargeOutcome,
  ChargeState,
  NewAttempt,
  NewPayment,
  PaymentAttemptData,
  PaymentData,
  PaymentStatus,
} from './payment.model.js';

const AMOUNT_MISMATCH = 'La pasarela cobró un monto distinto al pedido.';

/** Un cobro pedido por otro módulo. No sabe qué se está pagando. */
export class Payment {
  readonly reference: string;
  readonly customerId: string;
  readonly returnUrl: string;
  private currentAmount: Money;
  private paidBy: string | undefined;
  private appliedAt: Date | undefined;
  private readonly attemptList: PaymentAttempt[];

  private constructor(data: PaymentData) {
    this.reference = data.reference;
    this.customerId = data.customerId;
    this.returnUrl = data.returnUrl;
    this.currentAmount = data.amount;
    this.paidBy = data.paidBy;
    this.appliedAt = data.appliedAt;
    this.attemptList = data.attempts.map((attempt) =>
      PaymentAttempt.restore(attempt),
    );
  }

  static create(payment: NewPayment): Payment {
    if (!payment.reference.trim() || payment.amount.isZero()) {
      throw new InvalidPaymentError(
        'El pago necesita una referencia y un monto mayor que cero.',
      );
    }
    return new Payment({ ...payment, attempts: [] });
  }

  /** Recupera un pago guardado. */
  static restore(data: PaymentData): Payment {
    return new Payment(data);
  }

  get amount(): Money {
    return this.currentAmount;
  }

  get status(): PaymentStatus {
    return this.paidBy ? 'paid' : 'pending';
  }

  get attempts(): readonly PaymentAttemptData[] {
    return this.attemptList.map((attempt) => attempt.toData());
  }

  get openAttempt(): PaymentAttemptData | undefined {
    return this.attemptList.find((attempt) => attempt.isOpen())?.toData();
  }

  toData(): PaymentData {
    return {
      reference: this.reference,
      customerId: this.customerId,
      returnUrl: this.returnUrl,
      amount: this.currentAmount,
      paidBy: this.paidBy,
      appliedAt: this.appliedAt,
      attempts: this.attempts,
    };
  }

  /** Solo sin intentos abiertos: el cliente ya vio el monto anterior. */
  updateAmount(amount: Money): void {
    this.assertCanChange();
    if (amount.isZero() || amount.currency !== this.currentAmount.currency) {
      throw new InvalidPaymentError('El monto nuevo no es válido.');
    }
    this.currentAmount = amount;
  }

  startAttempt(attempt: NewAttempt): PaymentAttemptData {
    this.assertCanChange();
    const started = PaymentAttempt.start(attempt, this.currentAmount);
    this.attemptList.push(started);
    return started.toData();
  }

  /** Anota la respuesta al crear el cobro. Si el intento ya terminó, no cambia. */
  registerCharge(attemptId: string, creation: ChargeCreation): void {
    const attempt = this.find(attemptId);
    if (!attempt.isOpen()) return;
    if (creation.status === 'created') {
      attempt.process(creation.gatewayCode, creation.paymentUrl);
    } else if (creation.status === 'rejected') {
      attempt.reject(creation.reason);
    } else {
      attempt.markUncertain();
    }
  }

  /** Intento abierto que toca consultar, si no se consultó hace muy poco. */
  startCheck(
    now: Date,
    intervalSeconds: number,
  ): PaymentAttemptData | undefined {
    const attempt = this.attemptList.find((item) => item.isOpen());
    return attempt?.startCheck(now, intervalSeconds)
      ? attempt.toData()
      : undefined;
  }

  /** Aplica lo que respondió la pasarela. Repetirlo no cambia nada. */
  resolveAttempt(
    attemptId: string,
    state: ChargeState,
    context: { readonly now: Date; readonly refundId: string },
  ): AttemptResolution {
    const attempt = this.find(attemptId);
    if (state.status === 'approved') {
      return this.confirmAttempt(attempt, state, context);
    }
    if (!attempt.isOpen()) return {};

    switch (state.status) {
      case 'rejected':
        attempt.reject(state.reason);
        break;
      case 'closed':
        attempt.close();
        break;
      case 'not-found':
        if (attempt.isExpired(context.now)) attempt.close();
        break;
      case 'pending':
        attempt.process();
        break;
      case 'unknown':
        attempt.markUncertain();
        break;
    }
    return {};
  }

  /** Indica si es la primera vez. */
  markApplied(now: Date): boolean {
    if (!this.paidBy || this.appliedAt) return false;
    this.appliedAt = now;
    return true;
  }

  /** Reembolsa completo el cobro que pagó. Si ya se pidió, no crea otro. */
  requestRefund(
    refundId: string,
    reason: string,
    now: Date,
  ): Refund | undefined {
    if (!this.paidBy) throw new AttemptNotApprovedError();
    return this.refundAttempt(this.find(this.paidBy), {
      refundId,
      reason,
      now,
      kind: 'return',
    });
  }

  /** Resume un intento para el cliente. */
  outcomeOf(attemptId: string, now: Date): ChargeOutcome {
    if (this.paidBy) return { status: 'paid' };
    const attempt = this.find(attemptId);
    const { status, reason, paymentUrl, expiresAt } = attempt.toData();
    if (status === 'rejected') {
      return { status, reason: reason ?? 'La pasarela rechazó el pago.' };
    }
    return status === 'processing' && paymentUrl && !attempt.isExpired(now)
      ? { status: 'ready', paymentUrl, expiresAt }
      : { status: 'uncertain' };
  }

  private confirmAttempt(
    attempt: PaymentAttempt,
    state: Extract<ChargeState, { status: 'approved' }>,
    { now, refundId }: { readonly now: Date; readonly refundId: string },
  ): AttemptResolution {
    const { status, charge, amount, method } = attempt.toData();
    if (status === 'approved') return {};
    if (!state.amount.equals(charge)) {
      return attempt.flag(AMOUNT_MISMATCH)
        ? { alert: `${AMOUNT_MISMATCH} Pago ${this.reference}.` }
        : {};
    }

    attempt.approve(state.gatewayCode);
    if (this.paidBy || !amount.equals(this.currentAmount)) {
      return {
        refund: this.refundAttempt(attempt, {
          refundId,
          now,
          kind: 'unapplied-charge',
          reason: this.paidBy
            ? 'El pago ya estaba cobrado.'
            : 'El cobro llegó tarde y el monto ya había cambiado.',
        }),
      };
    }

    this.paidBy = attempt.id;
    return {
      confirmed: {
        name: PAYMENT_CONFIRMED,
        occurredAt: now,
        reference: this.reference,
        customerId: this.customerId,
        method,
        amount,
      },
    };
  }

  private refundAttempt(
    attempt: PaymentAttempt,
    refund: {
      readonly refundId: string;
      readonly reason: string;
      readonly now: Date;
      readonly kind: RefundKind;
    },
  ): Refund | undefined {
    const data = attempt.toData();
    if (data.status !== 'approved' || !data.gatewayCode) {
      throw new AttemptNotApprovedError();
    }
    if (data.refundId) return undefined;

    attempt.assignRefund(refund.refundId);
    return Refund.request({
      id: refund.refundId,
      reference: this.reference,
      attemptId: data.id,
      method: data.method,
      chargeCode: data.gatewayCode,
      charge: data.charge,
      amount: data.amount,
      kind: refund.kind,
      reason: refund.reason,
      requestedAt: refund.now,
    });
  }

  private assertCanChange(): void {
    if (this.paidBy) throw new PaymentAlreadyPaidError();
    if (this.openAttempt) throw new AttemptInProgressError();
  }

  private find(attemptId: string): PaymentAttempt {
    const attempt = this.attemptList.find(({ id }) => id === attemptId);
    if (!attempt) throw new PaymentNotFoundError();
    return attempt;
  }
}
