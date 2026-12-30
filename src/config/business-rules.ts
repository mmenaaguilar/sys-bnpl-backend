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
  },
  customer: {
    points: {
      /** Total mínimo para que una compra dé puntos. */
      minimumPurchase: Money.of(100_00, 'PEN'),
      /** Cada vez que el total lo contiene completo da un punto. */
      amountPerPoint: Money.of(10_00, 'PEN'),
      maxPerPurchase: 30,
      /** Puntos que resta el primer atraso, el segundo y los siguientes. */
      latePenalties: [10, 20, 30],
      /** Días en que un atraso agrava los siguientes. */
      lateWindowDays: 365,
    },
    /** De menor a mayor; el primero es el de un cliente nuevo. */
    purchaseLevels: [
      { points: 0, maxActivePurchases: 1 },
      { points: 10, maxActivePurchases: 2 },
      { points: 60, maxActivePurchases: 3 },
    ],
    /** De menor a mayor; el último es el tope. */
    limitLevels: [
      { points: 0, creditLimit: Money.of(300_00, 'PEN') },
      { points: 40, creditLimit: Money.of(400_00, 'PEN') },
      { points: 100, creditLimit: Money.of(500_00, 'PEN') },
      { points: 180, creditLimit: Money.of(600_00, 'PEN') },
    ],
    /** Días entre el primer pago y la primera subida, y entre subidas. */
    limitWaitDays: 60,
  },
  merchant: {
    commissionPercent: 8,
    /** Tiendas que puede registrar una misma persona. */
    maxPerOwner: 5,
    maxCollaborators: 10,
    /** Días que sirve la invitación a un colaborador. */
    invitationDays: 7,
    /** Fallos de un aviso a la tienda antes de alertar al administrador. */
    maxNoticeFailures: 10,
  },
  access: {
    loginCode: {
      validMinutes: 10,
      /** Intentos permitidos con el mismo código. */
      maxAttempts: 5,
      /** Códigos que se envían a un correo dentro de la ventana. */
      maxSends: 3,
      sendWindowMinutes: 15,
    },
    password: { minLength: 12, maxLength: 128 },
    /** Al superarlos, ese correo solo puede entrar con un código. */
    passwordAttempts: { maxAttempts: 5, windowMinutes: 15 },
    /** Minutos desde que entró en que puede cambiar su contraseña. */
    passwordChangeMinutes: 15,
    sessionHours: { standard: 30 * 24, admin: 8 },
  },
  payment: {
    attemptWindowMinutes: 10,
    /** Segundos entre dos consultas a la pasarela pedidas por el cliente. */
    checkIntervalSeconds: 10,
    /** Fallos seguidos de un reembolso antes de avisar al administrador. */
    maxRefundFailures: 5,
    /** Soles por dólar, en diezmilésimas: 3_7500 es 3.75. */
    penPerUsd: 3_7500,
  },
} as const;
