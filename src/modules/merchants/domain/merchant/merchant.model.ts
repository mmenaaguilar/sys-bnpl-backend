export type MerchantStatus =
  /** Espera que el administrador la apruebe. */
  | 'pending'
  | 'active'
  | 'suspended'
  /** Su dueño la desvinculó. No vuelve a vender. */
  | 'closed';

export interface Company {
  readonly ruc: string;
  /** Razón social. */
  readonly legalName: string;
  /** Dirección fiscal. */
  readonly address: string;
  readonly phone: string;
}

export interface MerchantSettings {
  readonly name: string;
  /**
   * Orígenes a los que se puede devolver al cliente, como `https://tienda.pe`.
   * Vacío hasta que se completan.
   */
  readonly returnOrigins: readonly string[];
  /** Dirección que recibe los avisos. Vacía hasta que se completa. */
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
  /** Falta solo en las tiendas de prueba y en las anteriores al RUC. */
  readonly company?: Company;
  /** Firma los avisos que se envían a la tienda. */
  readonly webhookSecret: string;
  readonly createdAt: Date;
}

export interface MerchantData extends NewMerchant {
  readonly status: MerchantStatus;
}

/** Lo que se muestra de una tienda. No incluye sus claves. */
export type MerchantSummary = Omit<MerchantData, 'keyHash' | 'webhookSecret'>;

/** Una tienda y qué relación tiene con ella quien la mira. */
export interface ManagedMerchant extends MerchantSummary {
  readonly access: 'owner' | 'collaborator';
}

export interface AddressPolicy {
  /** Permite `localhost` y `http`, solo para desarrollar. */
  readonly allowsLocal: boolean;
}
