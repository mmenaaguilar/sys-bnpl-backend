import { MemoryUnitOfWork } from '../../infrastructure/adapters/memory.unit-of-work.js';
import { Money } from '../../kernel/money/money.js';
import { CreditProfileMemoryRepository } from './adapters/memory/credit-profile-memory.repository.js';
import { PurchaseRejectedError } from './domain/credit-profile/credit-profile.errors.js';
import { RiskService } from './risk.service.js';

const pen = (cents: number) => Money.of(cents, 'PEN');
const customer = 'customer-1';

describe('RiskService', () => {
  let unitOfWork: MemoryUnitOfWork;
  let repository: CreditProfileMemoryRepository;
  let risk: RiskService;

  beforeEach(() => {
    unitOfWork = new MemoryUnitOfWork();
    repository = new CreditProfileMemoryRepository(unitOfWork);
    risk = new RiskService(repository, unitOfWork);
  });

  const availableLimit = async () =>
    (await risk.assess(customer, pen(1))).availableLimit;

  it('un cliente nuevo tiene S/ 300 de límite, y evaluarlo no guarda nada', async () => {
    expect(await risk.assess(customer, pen(300_00))).toEqual({
      approved: true,
      availableLimit: pen(300_00),
    });
    expect(await repository.findByCustomer(customer)).toBeUndefined();
  });

  it('reserva y libera el cupo de una compra', async () => {
    await risk.reserveLimit(customer, 'credit-1', pen(100_00));
    expect(await availableLimit()).toEqual(pen(200_00));

    await risk.releaseLimit(customer, 'credit-1', pen(100_00));
    expect(await risk.assess(customer, pen(300_00))).toMatchObject({
      approved: true,
    });
  });

  it('de dos compras simultáneas solo aprueba una', async () => {
    const results = await Promise.allSettled([
      risk.reserveLimit(customer, 'credit-1', pen(100_00)),
      risk.reserveLimit(customer, 'credit-2', pen(100_00)),
    ]);

    expect(results.map(({ status }) => status)).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect(await availableLimit()).toEqual(pen(200_00));
  });

  it('bloquea y desbloquea al cliente', async () => {
    await risk.block(customer, 'overdue');
    await expect(
      risk.reserveLimit(customer, 'credit-1', pen(10_00)),
    ).rejects.toThrow(PurchaseRejectedError);

    await risk.unblock(customer);
    await risk.reserveLimit(customer, 'credit-1', pen(10_00));
    expect(await availableLimit()).toEqual(pen(290_00));
  });

  it('una compra cumplida sube el nivel y devolverla lo baja', async () => {
    await risk.completePurchase(customer, 'credit-1', pen(100_00));
    await risk.reserveLimit(customer, 'credit-2', pen(250_00));
    await risk.reserveLimit(customer, 'credit-3', pen(250_00));
    expect(await availableLimit()).toEqual(pen(0));

    await risk.releaseLimit(customer, 'credit-3', pen(250_00));
    await risk.revokePurchase(customer, 'credit-1');
    expect(await availableLimit()).toEqual(pen(50_00));
  });

  it('no mezcla el cupo de clientes distintos', async () => {
    await risk.reserveLimit('customer-2', 'credit-1', pen(300_00));

    expect(await availableLimit()).toEqual(pen(300_00));
  });

  it('cambiar un perfil sin guardarlo no tiene efecto', async () => {
    await risk.reserveLimit(customer, 'credit-1', pen(100_00));
    const profile = await repository.findByCustomer(customer);
    profile?.releaseLimit('credit-1', pen(100_00));

    expect(await availableLimit()).toEqual(pen(200_00));
  });

  it('se deshace si falla la operación que lo contiene', async () => {
    await risk.reserveLimit(customer, 'credit-1', pen(100_00));

    const failing = unitOfWork.run(async () => {
      await risk.releaseLimit(customer, 'credit-1', pen(50_00));
      await risk.block('customer-2', 'overdue');
      throw new Error('fallo');
    });

    await expect(failing).rejects.toThrow('fallo');
    expect(await availableLimit()).toEqual(pen(200_00));
    expect(await repository.findByCustomer('customer-2')).toBeUndefined();
  });
});
