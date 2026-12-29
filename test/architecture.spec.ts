import { join } from 'node:path';
import { findViolations, readSourceFiles } from './architecture.js';

const check = (path: string, specifier: string) =>
  findViolations([{ path, imports: [specifier] }]);

describe('Arquitectura', () => {
  it('src respeta los límites', () => {
    const files = readSourceFiles(join(import.meta.dirname, '../src'));

    // Evita que la prueba pase por no haber leído nada.
    expect(
      files.find(({ path }) => path === 'app.module.ts')?.imports,
    ).toContain('./shared/shared.module.js');
    expect(findViolations(files)).toEqual([]);
  });

  const payment = 'modules/payments/domain/payment/payment.ts';
  const charge = 'modules/payments/use-cases/start-charge/start-charge.ts';
  const listener = 'modules/credits/adapters/events/credits.listener.ts';

  it.each([
    ['domain usa Money', payment, '../../../../shared/money/money.js'],
    ['domain usa domain', payment, './payment-attempt.js'],
    [
      'caso de uso usa contratos',
      charge,
      '../../contracts/payment-gateway.interface.js',
    ],
    [
      'caso de uso usa otro módulo por su puerta',
      charge,
      '../../../risk/index.js',
    ],
    ['caso de uso usa Injectable', charge, '@nestjs/common'],
    [
      'adaptador usa otro módulo por su puerta',
      listener,
      '../../../payments/index.js',
    ],
    ['adaptador usa cualquier paquete', listener, 'stripe'],
    [
      'app.module entra por la puerta',
      'app.module.ts',
      './modules/payments/index.js',
    ],
  ])('permite: %s', (_case, path, specifier) => {
    expect(check(path, specifier)).toEqual([]);
  });

  it.each([
    ['domain usa NestJS', payment, '@nestjs/common'],
    [
      'domain usa contratos',
      payment,
      '../../contracts/payment-gateway.interface.js',
    ],
    [
      'domain usa la configuración',
      payment,
      '../../../../config/business-rules.js',
    ],
    ['domain usa otro módulo', payment, '../../../risk/index.js'],
    [
      'contrato usa un adaptador',
      'modules/payments/contracts/a.interface.ts',
      '../adapters/a.js',
    ],
    [
      'caso de uso usa un adaptador',
      charge,
      '../../adapters/simulated/simulated.gateway.js',
    ],
    ['caso de uso llama a otro', charge, '../request-refund/request-refund.js'],
    [
      'caso de uso usa un adaptador común',
      charge,
      '../../../../shared/adapters/system.clock.js',
    ],
    ['caso de uso usa Express', charge, 'express'],
    [
      'entrar al interior de otro módulo',
      listener,
      '../../../payments/domain/payment/payment.js',
    ],
    ['importarse por su propia puerta', charge, '../../index.js'],
    [
      'shared usa un módulo',
      'shared/shared.module.ts',
      '../modules/payments/index.js',
    ],
    [
      'app.module entra al interior',
      'app.module.ts',
      './modules/payments/payments.module.js',
    ],
    [
      'una prueba entra al interior de otro módulo',
      'modules/credits/credits.spec.ts',
      '../payments/domain/payment/payment.js',
    ],
  ])('impide: %s', (_case, path, specifier) => {
    expect(check(path, specifier)).toHaveLength(1);
  });
});
