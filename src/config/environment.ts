/** Valores que dependen de dónde se ejecuta la aplicación. */
export const environment = {
  /** Front de sys-bnpl, sin barra final. */
  get frontUrl(): string {
    return (process.env.FRONT_URL || 'http://localhost:4200').replace(
      /\/+$/,
      '',
    );
  },
  /** Indica si corre en la computadora de quien desarrolla. */
  get isLocal(): boolean {
    return ['development', 'test'].includes(process.env.NODE_ENV ?? '');
  },
  /** Dónde está esta computadora, vista desde Docker, o `undefined` fuera de él. */
  get localStoresHost(): string | undefined {
    return environment.isLocal
      ? process.env.LOCAL_STORES_HOST || undefined
      : undefined;
  },
  /** Clave que cifra los secretos guardados: 32 bytes en hexadecimal. */
  get encryptionKey(): string | undefined {
    return process.env.ENCRYPTION_KEY || undefined;
  },
  /** Conexión a PostgreSQL, o `undefined` para guardar en memoria. */
  get databaseUrl(): string | undefined {
    return process.env.DATABASE_URL || undefined;
  },
  /** Correo de quien administra sys-bnpl, o `undefined` si no hay nadie. */
  get adminEmail(): string | undefined {
    return process.env.ADMIN_EMAIL?.trim().toLowerCase() || undefined;
  },
  /** Envío de correos con Resend, o `undefined` si no está configurado. */
  get resend() {
    const { RESEND_API_KEY: apiKey, EMAIL_FROM: from } = process.env;
    return apiKey
      ? { apiKey, from: from || 'sys-bnpl <onboarding@resend.dev>' }
      : undefined;
  },
  /** Inicio de sesión con Google, o `undefined` si no está configurado. */
  get google() {
    const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } =
      process.env;
    return clientId && clientSecret
      ? {
          clientId,
          clientSecret,
          redirectUri: `${environment.frontUrl}/api/auth/google/callback`,
        }
      : undefined;
  },
  /** Claves de PayPal, o `undefined` si no está configurado. */
  get paypal() {
    const {
      PAYPAL_CLIENT_ID: clientId,
      PAYPAL_CLIENT_SECRET: clientSecret,
      PAYPAL_WEBHOOK_ID: webhookId,
    } = process.env;
    return clientId && clientSecret
      ? { clientId, clientSecret, webhookId }
      : undefined;
  },
  /** Claves de Stripe, o `undefined` si no está configurado. */
  get stripe() {
    const {
      STRIPE_SECRET_KEY: secretKey,
      STRIPE_WEBHOOK_SECRET: webhookSecret,
    } = process.env;
    return secretKey ? { secretKey, webhookSecret } : undefined;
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
