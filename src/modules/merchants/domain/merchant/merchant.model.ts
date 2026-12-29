/** Tienda afiliada. */
export interface Merchant {
  readonly id: string;
  readonly name: string;
  /** Orígenes a los que se puede devolver al cliente, como `https://tienda.pe`. */
  readonly returnOrigins: readonly string[];
  readonly webhookUrl: string;
  /** Firma los avisos que se envían a la tienda. */
  readonly webhookSecret: string;
}
