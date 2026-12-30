import {
  InvalidMerchantError,
  MerchantNotActiveError,
  OwnMerchantPurchaseError,
} from './merchant.errors.js';
import type {
  AddressPolicy,
  MerchantData,
  MerchantKey,
  MerchantSettings,
  MerchantSummary,
  NewMerchant,
} from './merchant.model.js';
import { parseOrigin, parseWebhookUrl } from './web-address.js';

const MAX_NAME_LENGTH = 60;
const MAX_ORIGINS = 5;

/** Tienda afiliada. Una nueva no vende hasta que se aprueba. */
export class Merchant {
  private constructor(private data: MerchantData) {}

  static register(merchant: NewMerchant, policy: AddressPolicy): Merchant {
    return new Merchant({
      ...merchant,
      ...parseSettings(merchant, policy),
      status: 'pending',
    });
  }

  /** Recupera una tienda guardada. */
  static restore(data: MerchantData): Merchant {
    return new Merchant(data);
  }

  get id(): string {
    return this.data.id;
  }

  get name(): string {
    return this.data.name;
  }

  toData(): MerchantData {
    return { ...this.data, createdAt: new Date(this.data.createdAt) };
  }

  summary(): MerchantSummary {
    const { keyHash: _, webhookSecret: __, ...summary } = this.toData();
    return summary;
  }

  belongsTo(accountId: string): boolean {
    return this.data.ownerId === accountId;
  }

  update(settings: MerchantSettings, policy: AddressPolicy): void {
    this.data = { ...this.data, ...parseSettings(settings, policy) };
  }

  /** La clave anterior deja de servir. */
  changeKey({ keyHash, keyHint }: MerchantKey): void {
    this.data = { ...this.data, keyHash, keyHint };
  }

  /** Los avisos siguientes, también los reintentos, llevan la firma nueva. */
  changeWebhookSecret(webhookSecret: string): void {
    this.data = { ...this.data, webhookSecret };
  }

  /** Aprueba una tienda nueva o reactiva una suspendida. */
  activate(): void {
    this.data = { ...this.data, status: 'active' };
  }

  /** Deja de vender, pero conserva sus ventas y puede devolverlas. */
  suspend(): void {
    this.data = { ...this.data, status: 'suspended' };
  }

  assertCanSell(): void {
    if (this.data.status !== 'active') throw new MerchantNotActiveError();
  }

  /** Impide que el dueño se compre a sí mismo y cobre por adelantado. */
  assertCanSellTo(customerId: string): void {
    this.assertCanSell();
    if (this.belongsTo(customerId)) throw new OwnMerchantPurchaseError();
  }
}

function parseSettings(
  { name, returnOrigins, webhookUrl }: MerchantSettings,
  policy: AddressPolicy,
): MerchantSettings {
  const cleanName = name.trim().replace(/\s+/g, ' ');
  if (!cleanName || cleanName.length > MAX_NAME_LENGTH) {
    throw new InvalidMerchantError(
      `El nombre de la tienda debe tener entre 1 y ${MAX_NAME_LENGTH} letras.`,
    );
  }
  const origins = new Set(
    returnOrigins.map((origin) => parseOrigin(origin, policy)),
  );
  if (origins.size === 0 || origins.size > MAX_ORIGINS) {
    throw new InvalidMerchantError(
      `Registra entre 1 y ${MAX_ORIGINS} direcciones de retorno.`,
    );
  }
  return {
    name: cleanName,
    returnOrigins: [...origins],
    webhookUrl: parseWebhookUrl(webhookUrl, policy),
  };
}
