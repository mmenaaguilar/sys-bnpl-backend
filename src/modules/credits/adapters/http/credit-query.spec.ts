import { BadRequestException } from '@nestjs/common';
import { parseCreditQuery } from './credit-query.js';

describe('parseCreditQuery', () => {
  it('sin datos pide las cuatro primeras', () => {
    expect(parseCreditQuery({})).toEqual({ offset: 0, limit: 4 });
  });

  it('convierte la página y los filtros', () => {
    expect(
      parseCreditQuery({ page: '3', size: '2', orderId: 'o-1', ids: 'a,b' }),
    ).toEqual({ offset: 4, limit: 2, orderId: 'o-1', ids: ['a', 'b'] });
  });

  it('rechaza lo que no es válido', () => {
    for (const query of [
      { page: '0' },
      { size: '51' },
      { orderId: '' },
      { orderId: ['a', 'b'] },
      { ids: '' },
      { ids: 'a,'.repeat(50) },
    ]) {
      expect(() => parseCreditQuery(query)).toThrow(BadRequestException);
    }
  });
});
