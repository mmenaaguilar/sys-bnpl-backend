import { Inject, Injectable } from '@nestjs/common';
import { environment } from '../../../../config/environment.js';
import { type ChargeOutcome, StartCharge } from '../../../payments/index.js';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import { CreditNotFoundError } from '../../domain/credit/credit.errors.js';
import { installmentReference } from '../../domain/credit/credit.js';

export interface StartInstallmentPaymentInput {
  readonly creditId: string;
  readonly customerId: string;
  /** Número de la cuota. */
  readonly number: number;
  /** Código del medio de pago elegido. */
  readonly method: string;
}

/** Pide a `payments` el cobro de una cuota. */
@Injectable()
export class StartInstallmentPayment {
  constructor(
    @Inject(CREDIT_REPOSITORY) private readonly credits: CreditRepository,
    private readonly startCharge: StartCharge,
  ) {}

  /** El monto lo calcula el crédito, nunca el cliente. */
  async execute(input: StartInstallmentPaymentInput): Promise<ChargeOutcome> {
    const { creditId, customerId, number, method } = input;
    const credit = await this.credits.findById(creditId);
    if (credit?.customerId !== customerId) throw new CreditNotFoundError();
    if (credit.isInstallmentPaid(number)) return { status: 'paid' };
    return this.startCharge.execute({
      reference: installmentReference(creditId, number),
      customerId,
      amount: credit.installmentAmount(number),
      returnUrl: `${environment.frontUrl}/credits/${creditId}`,
      method,
    });
  }
}
