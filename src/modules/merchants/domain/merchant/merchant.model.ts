export type MerchantStatus =
  /** Espera que el administrador la apruebe. */
  'pending' | 'active' | 'suspended';

export interface MerchantSettings {
  readonly name: string;
  /** Orígenes a los que se puede devolver al cliente, como `https://tienda.pe`. */
  readonly returnOrigins: readonly string[];
  /** Dirección que recibe los avisos. */
  readonly webhookUrl: string;
}

export interface MerchantKey {
  readonly keyHash: string;
  /** Últimos caracteres de la clave, para reconocerla. */
  readonly keyHint: string;
}

export interface NewMerchant extends MerchantSettings, MerchantKey {
  readonly id: string;
  /** Cuenta del dueño. Las tiendas de prueba no tienen. */
  readonly ownerId?: string;
  /** Firma los avisos que se envían a la tienda. */
  readonly webhookSecret: string;
  readonly createdAt: Date;
}

export interface MerchantData extends NewMerchant {
  readonly status: MerchantStatus;
}

/** Lo que se muestra de una tienda. No incluye sus claves. */
export type MerchantSummary = Omit<MerchantData, 'keyHash' | 'webhookSecret'>;

export interface AddressPolicy {
  /** Permite `localhost` y `http`, solo para desarrollar. */
  readonly allowsLocal: boolean;
}
