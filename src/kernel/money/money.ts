import { CurrencyMismatchError, InvalidMoneyError } from './money.errors.js';

export type Currency = 'PEN' | 'USD';

/** Monto inmutable en céntimos enteros. Nunca es negativo. */
export class Money {
  private constructor(
    readonly cents: number,
    readonly currency: Currency,
  ) {
    Object.freeze(this);
  }

  static of(cents: number, currency: Currency): Money {
    if (!Number.isSafeInteger(cents) || cents < 0) {
      throw new InvalidMoneyError(
        'El monto debe ser un número entero de céntimos, cero o mayor.',
      );
    }
    return new Money(cents, currency);
  }

  static zero(currency: Currency): Money {
    return Money.of(0, currency);
  }

  static sum(amounts: readonly Money[], currency: Currency): Money {
    return amounts.reduce(
      (total, amount) => total.add(amount),
      Money.zero(currency),
    );
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return Money.of(this.cents + other.cents, this.currency);
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    if (other.cents > this.cents) {
      throw new InvalidMoneyError('El resultado no puede ser negativo.');
    }
    return Money.of(this.cents - other.cents, this.currency);
  }

  /** Calcula un porcentaje entero, redondeado al céntimo más cercano. */
  percentage(percent: number): Money {
    if (!Number.isSafeInteger(percent) || percent < 0) {
      throw new InvalidMoneyError(
        'El porcentaje debe ser entero y no negativo.',
      );
    }
    return Money.of(Math.round((this.cents * percent) / 100), this.currency);
  }

  /** Divide en partes iguales; la última absorbe los céntimos sobrantes. */
  split(parts: number): Money[] {
    if (!Number.isSafeInteger(parts) || parts < 1) {
      throw new InvalidMoneyError('El número de partes debe ser 1 o mayor.');
    }
    const base = Math.floor(this.cents / parts);
    const last = this.cents - base * (parts - 1);
    return Array.from({ length: parts }, (_, index) =>
      Money.of(index === parts - 1 ? last : base, this.currency),
    );
  }

  equals(other: Money): boolean {
    return this.cents === other.cents && this.currency === other.currency;
  }

  isGreaterThan(other: Money): boolean {
    this.assertSameCurrency(other);
    return this.cents > other.cents;
  }

  isZero(): boolean {
    return this.cents === 0;
  }

  private assertSameCurrency(other: Money): void {
    if (this.currency !== other.currency) {
      throw new CurrencyMismatchError(this.currency, other.currency);
    }
  }
}
