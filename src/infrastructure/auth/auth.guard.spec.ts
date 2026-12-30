import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { allowUserHeaders } from '../../../test/header.authenticator.js';
import { AppModule } from '../../app.module.js';
import { AllowRoles, Public } from './access.decorators.js';
import {
  type AuthenticatedUser,
  hasRole,
  type Role,
} from './authenticated-user.js';
import { CurrentUser } from './current-user.decorator.js';

@Controller('probe')
class ProbeController {
  @Get('private')
  private(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Public()
  @Get('public')
  public() {
    return { ok: true };
  }

  @AllowRoles('admin')
  @Get('admin')
  admin() {
    return { ok: true };
  }
}

const createApp = async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  }).compile();
  return module.createNestApplication<INestApplication<App>>();
};

describe('AuthGuard', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createApp();
    allowUserHeaders(app);
    await app.init();
  });

  afterAll(() => app.close());

  const get = (path: string, headers: Record<string, string> = {}) =>
    request(app.getHttpServer()).get(`/probe/${path}`).set(headers);

  it('rechaza una ruta privada sin usuario', () => get('private').expect(401));

  it('entrega el usuario al controlador', () =>
    get('private', { 'x-user-id': 'customer-1' }).expect(200, {
      id: 'customer-1',
      role: 'customer',
    }));

  it('permite una ruta marcada como pública', () => get('public').expect(200));

  it('cada rol incluye a los anteriores, pero no a la tienda', () => {
    const can = (role: Role, required: Role, needsProfile = false) =>
      hasRole({ id: 'x', role, needsProfile }, required);

    expect(can('admin', 'owner')).toBe(true);
    expect(can('owner', 'collaborator')).toBe(true);
    expect(can('collaborator', 'customer')).toBe(true);
    expect(can('collaborator', 'owner')).toBe(false);
    expect(can('owner', 'admin')).toBe(false);
    expect(can('admin', 'merchant')).toBe(false);
    expect(can('merchant', 'customer')).toBe(false);
    expect(can('newcomer', 'customer')).toBe(false);
    expect(can('admin', 'admin', true)).toBe(true);
    expect(can('admin', 'customer', true)).toBe(false);
  });

  it('comprueba el rol', async () => {
    await get('admin', { 'x-user-id': 'customer-1' }).expect(403);
    await get('admin', { 'x-user-id': 'a', 'x-user-role': 'admin' }).expect(
      200,
    );
  });

  it('la aplicación real no acepta el usuario por cabecera', async () => {
    const real = await createApp();
    await real.init();

    await request(real.getHttpServer())
      .get('/probe/private')
      .set({ 'x-user-id': 'ana', 'x-user-role': 'admin' })
      .expect(401);
    await real.close();
  });
});
