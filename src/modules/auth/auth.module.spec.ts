import { Test } from '@nestjs/testing';
import { InfrastructureModule } from '../../infrastructure/infrastructure.module.js';
import { ConsoleLoginCodeSender } from './adapters/console/console-login-code.sender.js';
import { ResendLoginCodeSender } from './adapters/resend/resend-login-code.sender.js';
import { AuthModule } from './auth.module.js';
import { LOGIN_CODE_SENDER } from './contracts/login-code-sender.interface.js';

describe('AuthModule', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('envía correos solo si Resend está configurado', async () => {
    const senderWith = async (key: string) => {
      vi.stubEnv('RESEND_API_KEY', key);
      const module = await Test.createTestingModule({
        imports: [InfrastructureModule, AuthModule],
      }).compile();
      return module.get(LOGIN_CODE_SENDER);
    };

    expect(await senderWith('')).toBeInstanceOf(ConsoleLoginCodeSender);
    expect(await senderWith('re_clave')).toBeInstanceOf(ResendLoginCodeSender);
  });
});
