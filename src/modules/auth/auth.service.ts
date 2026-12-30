import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../config/business-rules.js';
import { environment } from '../../config/environment.js';
import {
  CLOCK,
  type Clock,
} from '../../infrastructure/contracts/clock.interface.js';
import {
  EVENT_BUS,
  type EventBus,
} from '../../infrastructure/contracts/event-bus.interface.js';
import {
  UNIT_OF_WORK,
  type UnitOfWork,
} from '../../infrastructure/contracts/unit-of-work.interface.js';
import {
  ACCOUNT_REPOSITORY,
  type AccountRepository,
} from './contracts/account-repository.interface.js';
import {
  LOGIN_CODE_REPOSITORY,
  type LoginCodeRepository,
} from './contracts/login-code-repository.interface.js';
import {
  LOGIN_CODE_SENDER,
  type LoginCodeSender,
} from './contracts/login-code-sender.interface.js';
import {
  PASSWORD_ATTEMPTS_REPOSITORY,
  type PasswordAttemptsRepository,
} from './contracts/password-attempts-repository.interface.js';
import {
  SECRET_HASHER,
  type SecretHasher,
} from './contracts/secret-hasher.interface.js';
import {
  SESSION_REPOSITORY,
  type SessionRepository,
} from './contracts/session-repository.interface.js';
import {
  DniAlreadyUsedError,
  RecentSignInRequiredError,
  UnconfirmedIdentityError,
} from './domain/account/account.errors.js';
import {
  ADMIN_REVOKED,
  type AdminRevoked,
} from './domain/account/account.events.js';
import type {
  AccountRole,
  AccountSummary,
  Profile,
} from './domain/account/account.model.js';
import { Account } from './domain/account/account.js';
import type { ExternalIdentity } from './domain/account/identity.model.js';
import { InvalidLoginCodeError } from './domain/login-code/login-code.errors.js';
import { LoginCode } from './domain/login-code/login-code.js';
import type { Session } from './domain/session/session.model.js';
import { InvalidCredentialsError } from './domain/password-attempts/password-attempts.errors.js';
import { PasswordAttempts } from './domain/password-attempts/password-attempts.js';

const {
  loginCode,
  password: passwordRules,
  passwordAttempts,
  passwordChangeMinutes,
  sessionHours,
} = businessRules.access;

export interface SignIn {
  /** Valor secreto de la cookie. Solo se conoce en este momento. */
  readonly token: string;
  readonly expiresAt: Date;
  readonly account: AccountSummary;
}

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/** Cuentas y sesiones. Los demás módulos solo reciben el usuario actual. */
@Injectable()
export class AuthService {
  constructor(
    @Inject(ACCOUNT_REPOSITORY) private readonly accounts: AccountRepository,
    @Inject(LOGIN_CODE_REPOSITORY) private readonly codes: LoginCodeRepository,
    @Inject(PASSWORD_ATTEMPTS_REPOSITORY)
    private readonly attempts: PasswordAttemptsRepository,
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(LOGIN_CODE_SENDER) private readonly sender: LoginCodeSender,
    @Inject(SECRET_HASHER) private readonly hasher: SecretHasher,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** Responde igual tenga o no cuenta ese correo. */
  async requestCode(rawEmail: string): Promise<void> {
    const email = Account.normalizeEmail(rawEmail);
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const hash = await this.hasher.hash(code);
    await this.unitOfWork.run(async () => {
      const current =
        (await this.codes.findByEmail(email)) ?? LoginCode.for(email);
      current.issue(hash, this.clock.now(), loginCode);
      await this.codes.save(current);
    });
    await this.sender.send(email, code);
  }

  /** La primera vez también crea la cuenta: el correo ya quedó confirmado. */
  async signInWithCode(rawEmail: string, code: string): Promise<SignIn> {
    const email = Account.normalizeEmail(rawEmail);
    const hash = await this.startAttempt(email);
    if (!hash || !(await this.hasher.matches(code, hash))) {
      throw new InvalidLoginCodeError();
    }
    return this.unitOfWork.run(async () => {
      const current = await this.codes.findByEmail(email);
      if (!current?.use(hash)) throw new InvalidLoginCodeError();
      await this.codes.save(current);
      return this.openSession(await this.findOrCreate(email));
    });
  }

  /** Tarda y responde igual tenga o no cuenta ese correo. */
  async signInWithPassword(
    rawEmail: string,
    password: string,
  ): Promise<SignIn> {
    const email = Account.normalizeEmail(rawEmail);
    const hash = await this.unitOfWork.run(async () => {
      const attempts =
        (await this.attempts.findByEmail(email)) ?? PasswordAttempts.for(email);
      attempts.start(this.clock.now(), passwordAttempts);
      await this.attempts.save(attempts);
      const account = await this.accounts.findByEmail(email);
      return account?.toData().passwordHash;
    });
    if (!(await this.hasher.matches(password, hash ?? ''))) {
      throw new InvalidCredentialsError();
    }
    return this.unitOfWork.run(async () => {
      const account = await this.accounts.findByEmail(email);
      if (!account || account.toData().passwordHash !== hash) {
        throw new InvalidCredentialsError();
      }
      const attempts = await this.attempts.findByEmail(email);
      attempts?.clear();
      if (attempts) await this.attempts.save(attempts);
      return this.openSession(account);
    });
  }

  /** Lleva a la misma cuenta que los otros métodos si el correo coincide. */
  signInWithIdentity(identity: ExternalIdentity): Promise<SignIn> {
    return this.unitOfWork.run(async () => {
      const linked = await this.accounts.findByIdentity(identity);
      if (linked) return this.openSession(linked);
      if (!identity.ownsEmail) throw new UnconfirmedIdentityError();
      const account = await this.findOrCreate(
        Account.normalizeEmail(identity.email),
      );
      account.linkIdentity(identity);
      await this.accounts.save(account);
      return this.openSession(account);
    });
  }

  /**
   * Crea o cambia la contraseña y cierra las demás sesiones. Exige haber
   * entrado hace poco, por si alguien encuentra la sesión abierta.
   */
  async changePassword(
    token: string,
    password: string,
  ): Promise<AccountSummary> {
    const tokenHash = hashToken(token);
    const { accountId } = await this.findRecentSession(tokenHash);
    (await this.findAccount(accountId)).assertStrongPassword(
      password,
      passwordRules,
    );
    const passwordHash = await this.hasher.hash(password);
    return this.unitOfWork.run(async () => {
      await this.findRecentSession(tokenHash);
      const account = await this.findAccount(accountId);
      account.changePassword(passwordHash);
      await this.accounts.save(account);
      await this.sessions.deleteOthers(accountId, tokenHash);
      return account.summary();
    });
  }

  /** Devuelve `undefined` si la sesión no existe, venció o se cerró. */
  async findSession(token: string): Promise<AccountSummary | undefined> {
    const session = await this.sessions.find(hashToken(token));
    if (!session || this.clock.now() >= session.expiresAt) return undefined;
    return (await this.accounts.findById(session.accountId))?.summary();
  }

  async getAccount(id: string): Promise<AccountSummary | undefined> {
    return (await this.accounts.findById(id))?.summary();
  }

  /** Un DNI solo puede tener una cuenta: así nadie obtiene dos cupos. */
  completeProfile(id: string, profile: Profile): Promise<AccountSummary> {
    return this.unitOfWork.run(async () => {
      const account = await this.findAccount(id);
      account.completeProfile(profile);
      const { dni = '' } = account.toData().profile ?? {};
      if (await this.accounts.findByDni(dni)) throw new DniAlreadyUsedError();
      await this.accounts.save(account);
      return account.summary();
    });
  }

  /**
   * Administra solo la cuenta de `ADMIN_EMAIL`, aunque ya existiera. Quien
   * cambia de permiso debe volver a entrar.
   */
  syncAdmin(): Promise<void> {
    const { adminEmail } = environment;
    return this.unitOfWork.run(async () => {
      for (const account of await this.accounts.findByRole('admin')) {
        if (account.toData().email === adminEmail) continue;
        await this.replaceRole(account, 'customer');
        const event: AdminRevoked = {
          name: ADMIN_REVOKED,
          occurredAt: this.clock.now(),
          accountId: account.id,
        };
        await this.events.publish(event);
      }
      const admin = adminEmail && (await this.accounts.findByEmail(adminEmail));
      if (admin && admin.role !== 'admin') {
        await this.replaceRole(admin, 'admin');
      }
    });
  }

  /** Cambia el rol según sus tiendas. Un administrador lo sigue siendo. */
  async changeRole(
    id: string,
    role: Exclude<AccountRole, 'admin'>,
  ): Promise<void> {
    await this.unitOfWork.run(async () => {
      const account = await this.findAccount(id);
      if (account.role === 'admin' || account.role === role) return;
      account.changeRole(role);
      await this.accounts.save(account);
    });
  }

  /** Comprueba un DNI sin revelarlo. */
  async hasDni(id: string, dni: string): Promise<boolean> {
    return (await this.findAccount(id)).toData().profile?.dni === dni;
  }

  async signOut(token: string): Promise<void> {
    await this.sessions.delete(hashToken(token));
  }

  /** Conserva los códigos e intentos recientes, que limitan los siguientes. */
  async deleteExpired(): Promise<void> {
    const now = this.clock.now();
    const before = (minutes: number) =>
      new Date(now.getTime() - minutes * 60_000);
    await this.sessions.deleteExpired(now);
    await this.codes.deleteExpired(before(loginCode.sendWindowMinutes));
    await this.attempts.deleteUnusedSince(
      before(passwordAttempts.windowMinutes),
    );
  }

  private async replaceRole(
    account: Account,
    role: AccountRole,
  ): Promise<void> {
    account.changeRole(role);
    await this.accounts.save(account);
    await this.sessions.deleteAll(account.id);
  }

  private async findAccount(id: string): Promise<Account> {
    const account = await this.accounts.findById(id);
    if (!account) throw new Error(`No existe la cuenta ${id}.`);
    return account;
  }

  private async findRecentSession(tokenHash: string): Promise<Session> {
    const session = await this.sessions.find(tokenHash);
    const limit = this.clock.now().getTime() - passwordChangeMinutes * 60_000;
    if (!session || session.openedAt.getTime() <= limit) {
      throw new RecentSignInRequiredError();
    }
    return session;
  }

  /** Se guarda antes de comparar, para que un fallo también cuente. */
  private startAttempt(email: string): Promise<string | undefined> {
    return this.unitOfWork.run(async () => {
      const current = await this.codes.findByEmail(email);
      const hash = current?.startAttempt(this.clock.now(), loginCode);
      if (current && hash) await this.codes.save(current);
      return hash;
    });
  }

  private async findOrCreate(email: string): Promise<Account> {
    const existing = await this.accounts.findByEmail(email);
    if (existing) return existing;
    const account = Account.create({
      id: randomUUID(),
      email,
      role: email === environment.adminEmail ? 'admin' : 'customer',
      createdAt: this.clock.now(),
    });
    await this.accounts.save(account);
    return account;
  }

  private async openSession(account: Account): Promise<SignIn> {
    const token = randomBytes(32).toString('base64url');
    const hours =
      account.role === 'admin' ? sessionHours.admin : sessionHours.standard;
    const openedAt = this.clock.now();
    const expiresAt = new Date(openedAt.getTime() + hours * 3_600_000);
    await this.sessions.add({
      tokenHash: hashToken(token),
      accountId: account.id,
      openedAt,
      expiresAt,
    });
    return { token, expiresAt, account: account.summary() };
  }
}
