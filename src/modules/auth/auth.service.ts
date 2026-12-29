import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { businessRules } from '../../config/business-rules.js';
import { environment } from '../../config/environment.js';
import {
  CLOCK,
  type Clock,
} from '../../infrastructure/contracts/clock.interface.js';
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
  SECRET_HASHER,
  type SecretHasher,
} from './contracts/secret-hasher.interface.js';
import {
  SESSION_REPOSITORY,
  type SessionRepository,
} from './contracts/session-repository.interface.js';
import { DniAlreadyUsedError } from './domain/account/account.errors.js';
import type {
  AccountSummary,
  Profile,
} from './domain/account/account.model.js';
import { Account } from './domain/account/account.js';
import { InvalidLoginCodeError } from './domain/login-code/login-code.errors.js';
import { LoginCode } from './domain/login-code/login-code.js';

const { loginCode, sessionHours } = businessRules.access;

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
    @Inject(SESSION_REPOSITORY) private readonly sessions: SessionRepository,
    @Inject(LOGIN_CODE_SENDER) private readonly sender: LoginCodeSender,
    @Inject(SECRET_HASHER) private readonly hasher: SecretHasher,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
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
      const account = await this.accounts.findById(id);
      if (!account) throw new Error(`No existe la cuenta ${id}.`);
      account.completeProfile(profile);
      const { dni = '' } = account.toData().profile ?? {};
      if (await this.accounts.findByDni(dni)) throw new DniAlreadyUsedError();
      await this.accounts.save(account);
      return account.summary();
    });
  }

  async signOut(token: string): Promise<void> {
    await this.sessions.delete(hashToken(token));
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
    const hours = sessionHours[account.toData().role];
    const expiresAt = new Date(this.clock.now().getTime() + hours * 3_600_000);
    await this.sessions.add({
      tokenHash: hashToken(token),
      accountId: account.id,
      expiresAt,
    });
    return { token, expiresAt, account: account.summary() };
  }
}
