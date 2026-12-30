import { join } from 'node:path';
import { findViolations, readSourceFiles } from './architecture.js';

const check = (path: string, specifier: string) =>
  findViolations([{ path, imports: [specifier] }]);

describe('Arquitectura', () => {
  it('src respeta los límites', () => {
    const files = readSourceFiles(join(import.meta.dirname, '../src'));

    expect(
      files.find(({ path }) => path === 'app.module.ts')?.imports,
      'no se leyeron los archivos de src',
    ).toContain('./infrastructure/infrastructure.module.js');
    expect(findViolations(files)).toEqual([]);
  });

  const payment = 'modules/payments/domain/payment/payment.ts';
  const charge = 'modules/payments/use-cases/start-charge/start-charge.ts';
  const service = 'modules/risk/risk.service.ts';
  const listener = 'modules/credits/adapters/events/credits.listener.ts';

  it.each([
    ['domain usa Money', payment, '../../../../kernel/money/money.js'],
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
      'servicio usa contratos',
      service,
      './contracts/credit-profile-repository.interface.js',
    ],
    [
      'servicio usa la configuración',
      service,
      '../../config/business-rules.js',
    ],
    [
      'adaptador usa otro módulo por su puerta',
      listener,
      '../../../payments/index.js',
    ],
    ['adaptador usa cualquier paquete', listener, 'stripe'],
    [
      'adaptador usa el servicio de su módulo',
      'modules/merchants/adapters/http/merchants.controller.ts',
      '../../services/sales/sales.service.js',
    ],
    [
      'un servicio usa otro de su módulo',
      'modules/merchants/services/team/team.service.ts',
      '../stores/stores.service.js',
    ],
    [
      'caso de uso usa un contrato común',
      charge,
      '../../../../infrastructure/contracts/clock.interface.js',
    ],
    [
      'infrastructure usa kernel',
      'infrastructure/contracts/event-bus.interface.ts',
      '../../kernel/domain-event.js',
    ],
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
      'un servicio en su carpeta usa un adaptador',
      'modules/merchants/services/sales/sales.service.ts',
      '../../adapters/webhook/merchant-webhook.sender.js',
    ],
    [
      'un servicio en su carpeta usa HTTP',
      'modules/merchants/services/sales/sales.service.ts',
      '../../../../infrastructure/http/domain-error.filter.js',
    ],
    [
      'un servicio fuera de services',
      'modules/merchants/sales/sales.service.ts',
      '../domain/order/order.js',
    ],
    [
      'domain usa infrastructure',
      payment,
      '../../../../infrastructure/contracts/clock.interface.js',
    ],
    ['kernel usa NestJS', 'kernel/money/money.ts', '@nestjs/common'],
    [
      'kernel usa infrastructure',
      'kernel/money/money.ts',
      '../../infrastructure/contracts/clock.interface.js',
    ],
    [
      'kernel usa la configuración',
      'kernel/money/money.ts',
      '../../config/business-rules.js',
    ],
    [
      'kernel usa un módulo',
      'kernel/money/money.ts',
      '../../modules/payments/index.js',
    ],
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
      '../../../../infrastructure/adapters/system.clock.js',
    ],
    ['caso de uso usa Express', charge, 'express'],
    [
      'servicio usa un adaptador',
      service,
      './adapters/memory/credit-profile-memory.repository.js',
    ],
    [
      'servicio usa un adaptador común',
      service,
      '../../infrastructure/adapters/system.clock.js',
    ],
    ['servicio usa Express', service, 'express'],
    [
      'entrar al interior de otro módulo',
      listener,
      '../../../payments/domain/payment/payment.js',
    ],
    ['importarse por su propia puerta', charge, '../../index.js'],
    [
      'infrastructure usa un módulo',
      'infrastructure/infrastructure.module.ts',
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
