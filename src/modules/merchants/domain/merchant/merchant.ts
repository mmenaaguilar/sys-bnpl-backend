import { parseCompany } from './company.js';
import {
  InvalidCompanyError,
  InvalidMerchantError,
  MerchantClosedError,
  MerchantNotActiveError,
  MissingCompanyError,
  OwnMerchantPurchaseError,
} from './merchant.errors.js';
import type {
  AddressPolicy,
  Company,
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

  /** Las direcciones se pueden completar después. Sin ellas no crea pedidos. */
  static register(
    merchant: NewMerchant & { readonly company: Company },
    policy: AddressPolicy,
  ): Merchant {
    return new Merchant({
      ...merchant,
      ...(hasAddresses(merchant)
        ? parseSettings(merchant, policy)
        : { name: parseName(merchant.name) }),
      company: parseCompany(merchant.company),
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

  get ruc(): string | undefined {
    return this.data.company?.ruc;
  }

  get isClosed(): boolean {
    return this.data.status === 'closed';
  }

  /** Ya la revisó el administrador. */
  get wasApproved(): boolean {
    return this.data.status === 'active' || this.data.status === 'suspended';
  }

  /** Aprobada, conserva el RUC y la razón social que se revisaron. */
  updateCompany(changes: Company): void {
    this.assertOpen();
    const company = parseCompany(changes);
    const { company: current } = this.data;
    const isSame =
      company.ruc === current?.ruc && company.legalName === current.legalName;
    if (current && this.wasApproved && !isSame) {
      throw new InvalidCompanyError(
        'El RUC y la razón social no cambian después de aprobarla. Registra otra tienda.',
      );
    }
    this.data = { ...this.data, company };
  }

  update(settings: MerchantSettings, policy: AddressPolicy): void {
    this.assertOpen();
    this.data = { ...this.data, ...parseSettings(settings, policy) };
  }

  /** La clave anterior deja de servir. */
  changeKey({ keyHash, keyHint }: MerchantKey): void {
    this.assertOpen();
    this.data = { ...this.data, keyHash, keyHint };
  }

  /** Los avisos siguientes, también los reintentos, llevan la firma nueva. */
  changeWebhookSecret(webhookSecret: string): void {
    this.assertOpen();
    this.data = { ...this.data, webhookSecret };
  }

  /** Aprueba una tienda nueva o reactiva una suspendida. */
  activate(): void {
    this.assertOpen();
    if (this.data.ownerId && !this.data.company) {
      throw new MissingCompanyError();
    }
    this.data = { ...this.data, status: 'active' };
  }

  /** Deja de vender, pero conserva sus ventas y puede devolverlas. */
  suspend(): void {
    this.assertOpen();
    this.data = { ...this.data, status: 'suspended' };
  }

  /** La desvincula para siempre. Sus ventas y sus avisos continúan. */
  close(): void {
    this.data = { ...this.data, status: 'closed' };
  }

  assertCanSell(): void {
    if (this.data.status !== 'active') throw new MerchantNotActiveError();
  }

  assertOpen(): void {
    if (this.isClosed) throw new MerchantClosedError();
  }

  /** Impide que el dueño se compre a sí mismo y cobre por adelantado. */
  assertCanSellTo(customerId: string): void {
    this.assertCanSell();
    if (this.belongsTo(customerId)) throw new OwnMerchantPurchaseError();
  }
}

const hasAddresses = ({ returnOrigins, webhookUrl }: MerchantSettings) =>
  returnOrigins.length > 0 || webhookUrl !== '';

function parseName(name: string): string {
  const cleanName = name.trim().replace(/\s+/g, ' ');
  if (!cleanName || cleanName.length > MAX_NAME_LENGTH) {
    throw new InvalidMerchantError(
      `El nombre de la tienda debe tener entre 1 y ${MAX_NAME_LENGTH} letras.`,
    );
  }
  return cleanName;
}

function parseSettings(
  { name, returnOrigins, webhookUrl }: MerchantSettings,
  policy: AddressPolicy,
): MerchantSettings {
  const cleanName = parseName(name);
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
