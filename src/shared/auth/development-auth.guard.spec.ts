import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../../app.module.js';
import { AllowRoles, Public } from './access.decorators.js';
import type { AuthenticatedUser } from './authenticated-user.js';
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

const buildModule = () =>
  Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  }).compile();

describe('DevelopmentAuthGuard', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = (await buildModule()).createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());

  it('rechaza una ruta privada sin usuario', () =>
    request(app.getHttpServer()).get('/probe/private').expect(401));

  it('entrega el usuario al controlador, con rol de cliente por defecto', () =>
    request(app.getHttpServer())
      .get('/probe/private')
      .set('x-user-id', 'customer-1')
      .expect(200, { id: 'customer-1', role: 'customer' }));

  it('rechaza identificadores y roles inválidos', async () => {
    const server = app.getHttpServer();
    await request(server)
      .get('/probe/private')
      .set('x-user-id', 'a b')
      .expect(401);
    await request(server)
      .get('/probe/private')
      .set({ 'x-user-id': 'customer-1', 'x-user-role': 'root' })
      .expect(401);
  });

  it('permite una ruta marcada como pública', () =>
    request(app.getHttpServer()).get('/probe/public').expect(200));

  it('comprueba el rol', async () => {
    const server = app.getHttpServer();
    await request(server)
      .get('/probe/admin')
      .set('x-user-id', 'customer-1')
      .expect(403);
    await request(server)
      .get('/probe/admin')
      .set({ 'x-user-id': 'admin-1', 'x-user-role': 'admin' })
      .expect(200);
  });

  it.each(['production', ''])(
    'impide arrancar con NODE_ENV="%s"',
    async (environment) => {
      vi.stubEnv('NODE_ENV', environment);
      try {
        await expect(buildModule()).rejects.toThrow('NODE_ENV');
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );
});
