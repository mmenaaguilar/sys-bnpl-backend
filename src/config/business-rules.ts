import { Money } from '../kernel/money/money.js';

/**
 * Valores configurables del negocio. Un cambio solo afecta a compras nuevas:
 * cada crédito guarda una copia de sus condiciones al crearse.
 */
export const businessRules = {
  credit: {
    /** Días desde la compra en que vence cada cuota. */
    installmentDueDays: [0, 15, 30, 45],
    lateFeePerInstallment: Money.of(5_00, 'PEN'),
    maxLateFeePerCredit: Money.of(15_00, 'PEN'),
    /** Días de atraso tras los que el crédito se registra como pérdida. */
    writeOffAfterDays: 60,
    reminderDaysBefore: 3,
    /** Minutos para pagar la primera cuota antes de anular el crédito. */
    firstPaymentWindowMinutes: 60,
    /** Días en que se siguen buscando cobros tardíos de un crédito cerrado. */
    latePaymentSearchDays: 7,
  },
  customerLevels: {
    /** Total mínimo para que una compra cumplida cuente. */
    minimumPurchase: Money.of(100_00, 'PEN'),
    /** De menor a mayor; el primero es el de un cliente nuevo. */
    levels: [
      {
        completedPurchases: 0,
        maxActivePurchases: 1,
        creditLimit: Money.of(300_00, 'PEN'),
      },
      {
        completedPurchases: 1,
        maxActivePurchases: 2,
        creditLimit: Money.of(500_00, 'PEN'),
      },
      {
        completedPurchases: 3,
        maxActivePurchases: 3,
        creditLimit: Money.of(800_00, 'PEN'),
      },
    ],
  },
  merchant: {
    commissionPercent: 8,
    /** Fallos de un aviso a la tienda antes de alertar al administrador. */
    maxNoticeFailures: 10,
  },
  payment: {
    attemptWindowMinutes: 10,
    /** Fallos seguidos de un reembolso antes de avisar al administrador. */
    maxRefundFailures: 5,
    /** Soles por dólar, en diezmilésimas: 3_7500 es 3.75. */
    penPerUsd: 3_7500,
  },
} as const;
