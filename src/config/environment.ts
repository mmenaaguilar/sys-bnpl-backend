/** Valores que dependen de dónde se ejecuta la aplicación. */
export const environment = {
  /** Front de sys-bnpl, sin barra final. */
  get frontUrl(): string {
    return (process.env.FRONT_URL || 'http://localhost:4200').replace(
      /\/+$/,
      '',
    );
  },
  /** Claves de Mercado Pago, o `undefined` si no está configurado. */
  get mercadoPago() {
    const {
      MERCADO_PAGO_ACCESS_TOKEN: accessToken,
      MERCADO_PAGO_WEBHOOK_SECRET: webhookSecret,
      MERCADO_PAGO_PAYER_EMAIL: payerEmail,
    } = process.env;
    return accessToken && payerEmail
      ? { accessToken, webhookSecret, payerEmail }
      : undefined;
  },
};
