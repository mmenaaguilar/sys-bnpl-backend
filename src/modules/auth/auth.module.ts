import { Module } from '@nestjs/common';
import { environment } from '../../config/environment.js';
import {
  CLOCK,
  type Clock,
} from '../../infrastructure/contracts/clock.interface.js';
import { ConsoleLoginCodeSender } from './adapters/console/console-login-code.sender.js';
import { ScryptHasher } from './adapters/crypto/scrypt.hasher.js';
import { GoogleIdentityProvider } from './adapters/google/google-identity.provider.js';
import { AuthController } from './adapters/http/auth.controller.js';
import { GoogleController } from './adapters/http/google.controller.js';
import { SessionAuthenticator } from './adapters/http/session.authenticator.js';
import { AccountMemoryRepository } from './adapters/memory/account-memory.repository.js';
import { LoginCodeMemoryRepository } from './adapters/memory/login-code-memory.repository.js';
import { PasswordAttemptsMemoryRepository } from './adapters/memory/password-attempts-memory.repository.js';
import { SessionMemoryRepository } from './adapters/memory/session-memory.repository.js';
import { ResendLoginCodeSender } from './adapters/resend/resend-login-code.sender.js';
import { AuthService } from './auth.service.js';
import { ACCOUNT_REPOSITORY } from './contracts/account-repository.interface.js';
import { IDENTITY_PROVIDER } from './contracts/identity-provider.interface.js';
import { LOGIN_CODE_REPOSITORY } from './contracts/login-code-repository.interface.js';
import { LOGIN_CODE_SENDER } from './contracts/login-code-sender.interface.js';
import { PASSWORD_ATTEMPTS_REPOSITORY } from './contracts/password-attempts-repository.interface.js';
import { SECRET_HASHER } from './contracts/secret-hasher.interface.js';
import { SESSION_REPOSITORY } from './contracts/session-repository.interface.js';

@Module({
  controllers: [AuthController, GoogleController],
  providers: [
    AuthService,
    SessionAuthenticator,
    { provide: ACCOUNT_REPOSITORY, useClass: AccountMemoryRepository },
    { provide: LOGIN_CODE_REPOSITORY, useClass: LoginCodeMemoryRepository },
    {
      provide: PASSWORD_ATTEMPTS_REPOSITORY,
      useClass: PasswordAttemptsMemoryRepository,
    },
    { provide: SESSION_REPOSITORY, useClass: SessionMemoryRepository },
    {
      provide: LOGIN_CODE_SENDER,
      useFactory: () => {
        const { resend } = environment;
        if (!resend) return new ConsoleLoginCodeSender();
        const isDevelopment = process.env.NODE_ENV === 'development';
        return new ResendLoginCodeSender({
          ...resend,
          fallback: isDevelopment ? new ConsoleLoginCodeSender() : undefined,
        });
      },
    },
    {
      provide: IDENTITY_PROVIDER,
      useFactory: (clock: Clock) => {
        const { google } = environment;
        return google
          ? new GoogleIdentityProvider({ ...google, now: () => clock.now() })
          : null;
      },
      inject: [CLOCK],
    },
    { provide: SECRET_HASHER, useClass: ScryptHasher },
  ],
})
export class AuthModule {}
