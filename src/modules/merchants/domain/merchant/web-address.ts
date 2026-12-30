import { InvalidMerchantError } from './merchant.errors.js';
import type { AddressPolicy } from './merchant.model.js';

const MAX_LENGTH = 500;
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
const RESERVED_NAME = /(^|\.)(localhost|local|internal|lan|home|test)$/;
/** Un dominio público: partes separadas por puntos y una última con letras. */
const PUBLIC_NAME = /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*[a-z0-9]$/;

/** Lee una dirección pública con `https`. Una IP nunca se acepta. */
function parseAddress(text: string, { allowsLocal }: AddressPolicy): URL {
  const value = text.trim();
  if (value.length > MAX_LENGTH || !URL.canParse(value)) {
    throw new InvalidMerchantError(`La dirección ${show(value)} no es válida.`);
  }
  const url = new URL(value);
  const isLocal =
    allowsLocal &&
    LOCAL_HOSTS.includes(url.hostname) &&
    ['http:', 'https:'].includes(url.protocol);
  const isPublic =
    url.protocol === 'https:' &&
    PUBLIC_NAME.test(url.hostname) &&
    !RESERVED_NAME.test(url.hostname);
  if (url.username || url.password || (!isLocal && !isPublic)) {
    throw new InvalidMerchantError(
      `La dirección ${show(value)} debe ser pública y empezar con https.`,
    );
  }
  return url;
}

export function parseOrigin(text: string, policy: AddressPolicy): string {
  const url = parseAddress(text, policy);
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new InvalidMerchantError(
      `Escribe solo el sitio, como ${url.origin}, sin la página.`,
    );
  }
  return url.origin;
}

export function parseWebhookUrl(text: string, policy: AddressPolicy): string {
  const url = parseAddress(text, policy);
  url.hash = '';
  return url.href;
}

const show = (value: string) => `«${value.slice(0, 60)}»`;
