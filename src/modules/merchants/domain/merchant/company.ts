import { InvalidCompanyError } from './merchant.errors.js';
import type { Company } from './merchant.model.js';

const RUC = /^(10|15|16|17|20)\d{9}$/;
const RUC_WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const PHONE = /^\+?\d{7,15}$/;

/** Limpia y comprueba los datos de la empresa. */
export function parseCompany(company: Company): Company {
  const ruc = company.ruc.replace(/\s/g, '');
  if (!isValidRuc(ruc)) {
    throw new InvalidCompanyError(
      'El RUC no es válido. Revisa sus 11 números.',
    );
  }
  const phone = company.phone.replace(/[\s()-]/g, '');
  if (!PHONE.test(phone)) {
    throw new InvalidCompanyError('El teléfono debe tener de 7 a 15 números.');
  }
  return {
    ruc,
    legalName: parseText(company.legalName, 'la razón social', 120),
    address: parseText(company.address, 'la dirección fiscal', 200),
    phone,
  };
}

/** DNI que contiene el RUC de una persona natural. */
export const dniOf = (ruc: string): string | undefined =>
  ruc.startsWith('10') ? ruc.slice(2, 10) : undefined;

/** El último número se calcula con los otros diez. */
function isValidRuc(ruc: string): boolean {
  if (!RUC.test(ruc)) return false;
  const sum = RUC_WEIGHTS.reduce(
    (total, weight, index) => total + weight * Number(ruc[index]),
    0,
  );
  return (11 - (sum % 11)) % 10 === Number(ruc[10]);
}

function parseText(value: string, label: string, maxLength: number): string {
  const text = value.trim().replace(/\s+/g, ' ');
  if (!text || text.length > maxLength) {
    throw new InvalidCompanyError(
      `Escribe ${label}, con ${maxLength} letras como máximo.`,
    );
  }
  return text;
}
