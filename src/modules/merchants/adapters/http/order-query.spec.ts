import { BadRequestException } from '@nestjs/common';
import { parseOrderQuery } from './order-query.js';

describe('parseOrderQuery', () => {
  it('sin datos pide los cinco primeros', () => {
    expect(parseOrderQuery({})).toEqual({ offset: 0, limit: 5 });
  });

  it('convierte la página, y el día va de medianoche a medianoche en Perú', () => {
    expect(
      parseOrderQuery({ page: '3', size: '10', day: '2026-12-31' }),
    ).toEqual({
      offset: 20,
      limit: 10,
      from: new Date('2026-12-31T05:00:00Z'),
      until: new Date('2027-01-01T05:00:00Z'),
    });
  });

  it('rechaza lo que no es válido', () => {
    for (const query of [
      { page: '0' },
      { page: '-1' },
      { page: '1.5' },
      { page: ['1', '2'] },
      { size: '51' },
      { size: '' },
      { day: '' },
      { day: '30/12/2026' },
      { day: '2026-02-31' },
      { day: '2026-13-01' },
    ]) {
      expect(() => parseOrderQuery(query)).toThrow(BadRequestException);
    }
  });
});
