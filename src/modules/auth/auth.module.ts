import { Module } from '@nestjs/common';
import { persisted } from '../../infrastructure/adapters/persistence.js';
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
import { AuthJobs } from './adapters/jobs/auth.jobs.js';
import { AccountMemoryRepository } from './adapters/memory/account-memory.repository.js';
import { LoginCodeMemoryRepository } from './adapters/memory/login-code-memory.repository.js';
import { PasswordAttemptsMemoryRepository } from './adapters/memory/password-attempts-memory.repository.js';
import { SessionMemoryRepository } from './adapters/memory/session-memory.repository.js';
import { AccountPostgresRepository } from './adapters/postgres/account-postgres.repository.js';
import { LoginCodePostgresRepository } from './adapters/postgres/login-code-postgres.repository.js';
import { PasswordAttemptsPostgresRepository } from './adapters/postgres/password-attempts-postgres.repository.js';
import { SessionPostgresRepository } from './adapters/postgres/session-postgres.repository.js';
import { ResendLoginCodeSender } from './adapters/resend/resend-login-code.sender.js';
import { AdminRoleStartup } from './adapters/startup/admin-role.startup.js';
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
    AuthJobs,
    AdminRoleStartup,
    persisted(
      ACCOUNT_REPOSITORY,
      AccountMemoryRepository,
      AccountPostgresRepository,
    ),
    persisted(
      LOGIN_CODE_REPOSITORY,
      LoginCodeMemoryRepository,
      LoginCodePostgresRepository,
    ),
    persisted(
      PASSWORD_ATTEMPTS_REPOSITORY,
      PasswordAttemptsMemoryRepository,
      PasswordAttemptsPostgresRepository,
    ),
    persisted(
      SESSION_REPOSITORY,
      SessionMemoryRepository,
      SessionPostgresRepository,
    ),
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
  exports: [AuthService],
})
export class AuthModule {}
