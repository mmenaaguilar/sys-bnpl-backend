import { Module } from '@nestjs/common';
import { ConsoleLoginCodeSender } from './adapters/console/console-login-code.sender.js';
import { ScryptHasher } from './adapters/crypto/scrypt.hasher.js';
import { AuthController } from './adapters/http/auth.controller.js';
import { SessionAuthenticator } from './adapters/http/session.authenticator.js';
import { AccountMemoryRepository } from './adapters/memory/account-memory.repository.js';
import { LoginCodeMemoryRepository } from './adapters/memory/login-code-memory.repository.js';
import { SessionMemoryRepository } from './adapters/memory/session-memory.repository.js';
import { AuthService } from './auth.service.js';
import { ACCOUNT_REPOSITORY } from './contracts/account-repository.interface.js';
import { LOGIN_CODE_REPOSITORY } from './contracts/login-code-repository.interface.js';
import { LOGIN_CODE_SENDER } from './contracts/login-code-sender.interface.js';
import { SECRET_HASHER } from './contracts/secret-hasher.interface.js';
import { SESSION_REPOSITORY } from './contracts/session-repository.interface.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    SessionAuthenticator,
    { provide: ACCOUNT_REPOSITORY, useClass: AccountMemoryRepository },
    { provide: LOGIN_CODE_REPOSITORY, useClass: LoginCodeMemoryRepository },
    { provide: SESSION_REPOSITORY, useClass: SessionMemoryRepository },
    { provide: LOGIN_CODE_SENDER, useClass: ConsoleLoginCodeSender },
    { provide: SECRET_HASHER, useClass: ScryptHasher },
  ],
})
export class AuthModule {}
