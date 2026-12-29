import { Inject, Injectable, Logger } from '@nestjs/common';
import { businessRules } from '../../../../config/business-rules.js';
import {
  CLOCK,
  type Clock,
} from '../../../../infrastructure/contracts/clock.interface.js';
import {
  NOTIFIER,
  type Notifier,
} from '../../../../infrastructure/contracts/notifier.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../../../infrastructure/contracts/unit-of-work.interface.js';
import { processInBatches } from '../../../../kernel/batches.js';
import type { Money } from '../../../../kernel/money/money.js';
import {
  CREDIT_REPOSITORY,
  type CreditRepository,
} from '../../contracts/credit-repository.interface.js';
import type { ReminderKind } from '../../domain/credit/credit.model.js';

const { reminderDaysBefore } = businessRules.credit;

const SUBJECTS: Record<ReminderKind, string> = {
  upcoming: 'Tu cuota vence pronto',
  'due-today': 'Tu cuota vence hoy',
  overdue: 'Tu cuota está atrasada',
};

const format = ({ cents }: Money) =>
  `S/ ${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

/** Recuerda las cuotas 3 días antes, el mismo día y tras el atraso. */
@Injectable()
export class SendReminders {
  private readonly logger = new Logger(SendReminders.name);

  constructor(
    @Inject(CREDIT_REPOSITORY) private readonly credits: CreditRepository,
    @Inject(NOTIFIER) private readonly notifier: Notifier,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Anota cada recordatorio antes de enviarlo, para no repetirlo. */
  async execute(): Promise<void> {
    await processInBatches(
      (page) =>
        this.credits.findToRemind(this.clock.now(), reminderDaysBefore, page),
      async (id) => {
        try {
          await this.remind(id);
        } catch (error) {
          this.logger.error(`No se pudo recordar el crédito ${id}`, error);
        }
      },
    );
  }

  private async remind(creditId: string): Promise<void> {
    const pending = await this.unitOfWork.run(async () => {
      const credit = await this.credits.findById(creditId);
      const reminders = credit?.takeReminders(
        this.clock.now(),
        reminderDaysBefore,
      );
      if (!credit || !reminders?.length) return undefined;
      await this.credits.save(credit);
      return { reminders, ...credit.toData() };
    });
    if (!pending) return;
    for (const { installment, kind, amount } of pending.reminders) {
      await this.notifier.notify({
        recipientId: pending.customerId,
        subject: SUBJECTS[kind],
        message: `Cuota ${installment} de tu compra en ${pending.merchantName}: ${format(amount)}.`,
      });
    }
  }
}
