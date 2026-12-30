import { dniOf, parseCompany } from './company.js';
import { InvalidCompanyError } from './merchant.errors.js';

const company = {
  ruc: '20100070970',
  legalName: ' Calzados   Rosa S.A.C. ',
  address: 'Av. Bolognesi 123, Tacna',
  phone: '+51 952 000-111',
};

describe('parseCompany', () => {
  it('limpia los datos', () => {
    expect(parseCompany(company)).toEqual({
      ...company,
      legalName: 'Calzados Rosa S.A.C.',
      phone: '+51952000111',
    });
  });

  it.each(['20100070970', '20131312955', '20 100 070 970', '10400000030'])(
    'acepta el RUC %s',
    (ruc) => {
      expect(() => parseCompany({ ...company, ruc })).not.toThrow();
    },
  );

  it.each(['20100070971', '30100070970', '2010007097', '201000709700', ''])(
    'rechaza el RUC «%s»',
    (ruc) => {
      expect(() => parseCompany({ ...company, ruc })).toThrow(
        InvalidCompanyError,
      );
    },
  );

  it.each([{ legalName: ' ' }, { address: 'x'.repeat(201) }, { phone: '12a' }])(
    'rechaza %o',
    (changes) => {
      expect(() => parseCompany({ ...company, ...changes })).toThrow(
        InvalidCompanyError,
      );
    },
  );

  it('solo el RUC de una persona contiene un DNI', () => {
    expect(dniOf('10400000030')).toBe('40000003');
    expect(dniOf('20100070970')).toBeUndefined();
  });
});
